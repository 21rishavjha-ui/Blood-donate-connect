"""
Blood Donate Connect — Hardened Production Flask + Cloud Firestore & Firebase Auth Backend
"""
from datetime import date, datetime, timedelta
from email.message import EmailMessage
from functools import wraps
import hmac
import os
import re
import secrets
import smtplib
import time

from dotenv import load_dotenv
import firebase_admin
from firebase_admin import auth as firebase_auth, credentials, firestore
from flask import Flask, jsonify, render_template, request, session
from flask_limiter import Limiter
from flask_limiter.util import get_remote_address
from flask_sqlalchemy import SQLAlchemy
from flask_talisman import Talisman
from flask_wtf.csrf import CSRFError, CSRFProtect, generate_csrf
import requests
from werkzeug.security import check_password_hash, generate_password_hash

load_dotenv()

# ---------------------------------------------------------------------------
# Environment & Security Configuration
# ---------------------------------------------------------------------------
FLASK_ENV = os.getenv("FLASK_ENV", "development").lower()
IS_PRODUCTION = FLASK_ENV == "production"
IS_LOCAL_HOST = os.getenv("HOST", "127.0.0.1") in ("127.0.0.1", "localhost") and not os.getenv("DYNO")
FORCE_HTTPS = (IS_PRODUCTION and not IS_LOCAL_HOST) or os.getenv("FORCE_HTTPS", "false").lower() == "true"

BASE_DIR = os.path.abspath(os.path.dirname(__file__))
USE_SQLITE = os.getenv("USE_SQLITE", "true").lower() == "true"
FIREBASE_KEY_PATH = os.path.join(BASE_DIR, "firebase-key.json")
FIREBASE_WEB_API_KEY = os.environ.get("FIREBASE_WEB_API_KEY", "").strip()

secret_key = os.environ.get("FLASK_SECRET_KEY") or os.environ.get("SECRET_KEY")
if not secret_key:
    if IS_PRODUCTION:
        raise RuntimeError("FLASK_SECRET_KEY environment variable must be set in production.")
    secret_key = secrets.token_hex(32)

database_url = os.environ.get("DATABASE_URL")
if USE_SQLITE or not database_url:
    database_url = f"sqlite:///{os.path.join(BASE_DIR, 'blood_donate_connect.db')}"

app = Flask(__name__)
app.config["SECRET_KEY"] = secret_key
app.config["SQLALCHEMY_DATABASE_URI"] = database_url
app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False

# Secure Session & Cookie Configuration
app.config["SESSION_COOKIE_HTTPONLY"] = True
app.config["SESSION_COOKIE_SAMESITE"] = "Lax"
app.config["SESSION_COOKIE_SECURE"] = FORCE_HTTPS
app.config["PERMANENT_SESSION_LIFETIME"] = timedelta(minutes=30)

# Extensions: Database, CSRF, Rate Limiter, Security Headers (Talisman)
db = SQLAlchemy(app)
csrf = CSRFProtect(app)
limiter = Limiter(
    key_func=get_remote_address,
    app=app,
    storage_uri=os.getenv("RATELIMIT_STORAGE_URI", "memory://"),
    default_limits=["200 per hour"]
)

CSP_POLICY = {
    "default-src": ["'self'"],
    "script-src": [
        "'self'",
        "'unsafe-inline'",
        "https://cdn.tailwindcss.com",
        "https://www.gstatic.com",
        "https://www.google.com",
        "https://apis.google.com",
    ],
    "style-src": ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
    "font-src": ["'self'", "https://fonts.gstatic.com"],
    "img-src": ["'self'", "data:", "https://www.gstatic.com"],
    "frame-src": [
        "'self'",
        "https://www.google.com",
        "https://blood-donate-connect.firebaseapp.com",
    ],
    "connect-src": [
        "'self'",
        "https://*.googleapis.com",
        "https://*.firebaseio.com",
        "https://www.google.com",
    ],
}
Talisman(
    app,
    content_security_policy=CSP_POLICY,
    force_https=FORCE_HTTPS,
    strict_transport_security=FORCE_HTTPS,
    session_cookie_secure=FORCE_HTTPS,
    session_cookie_http_only=True,
)

# ---------------------------------------------------------------------------
# Firebase Admin SDK & Cloud Firestore Initialization
# ---------------------------------------------------------------------------
import json

firestore_db = None
cred_json = os.environ.get("FIREBASE_CREDENTIALS_JSON")

if cred_json or os.path.exists(FIREBASE_KEY_PATH):
    if not firebase_admin._apps:
        if cred_json:
            cred = credentials.Certificate(json.loads(cred_json))
        else:
            cred = credentials.Certificate(FIREBASE_KEY_PATH)
        firebase_admin.initialize_app(cred)
    firestore_db = firestore.client()
    print("[Blood Donate Connect] Connected to Cloud Firestore")

VALID_BLOOD_GROUPS = ("A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-")
VALID_LOCALITIES = (
    "KR Puram",
    "Whitefield",
    "Indiranagar",
    "Marathahalli",
    "Hebbal",
    "Electronic City",
)
VALID_URGENCIES = ("Critical - Within 2 Hours", "Urgent - Today")
COOLDOWN_DAYS = 90
HTML_TAG_RE = re.compile(r"<[^>]*>")
INDIAN_MOBILE_RE = re.compile(r"^[6-9]\d{9}$")
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")

HOSPITAL_EMAIL_MAP = {
    "admin.manipal@blooddonate.in": 1,
    "admin.sathyasai@blooddonate.in": 2,
    "admin.lions@blooddonate.in": 3,
    "admin.kempegowda@blooddonate.in": 4,
}


# ---------------------------------------------------------------------------
# Input Sanitization & Phone Privacy Helpers
# ---------------------------------------------------------------------------
def sanitize_text(value, max_len=160):
    """Strip HTML tags and normalize whitespace to prevent XSS."""
    cleaned = HTML_TAG_RE.sub("", str(value or ""))
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned[:max_len]


def normalize_indian_phone(raw_phone):
    """Validate and normalize an Indian 10-digit mobile number."""
    digits = re.sub(r"\D", "", str(raw_phone or ""))
    if len(digits) == 12 and digits.startswith("91"):
        digits = digits[2:]
    elif len(digits) == 11 and digits.startswith("0"):
        digits = digits[1:]

    if not INDIAN_MOBILE_RE.match(digits):
        raise ValueError("Enter a valid 10-digit Indian mobile number starting with 6–9.")
    return f"+91 {digits[:5]} {digits[5:]}"


def mask_phone(phone):
    """Mask a phone number as 98XXXXXX10 for public directory listing."""
    digits = re.sub(r"\D", "", str(phone or ""))
    if len(digits) >= 10:
        core = digits[-10:]
        return f"{core[:2]}XXXXXX{core[-2:]}"
    return "XXXXXXXXXX"


def format_sos_payload(doc_id, data):
    units = int(data.get("units", 1))
    urgency = data.get("urgency", "Urgent - Today")
    units_label = "1 Unit" if units == 1 else f"{units} Units"
    urgency_tag = "CRITICAL" if str(urgency).startswith("Critical") else "URGENT"
    return {
        "id": doc_id,
        "patientName": data.get("patientName", "Emergency Patient"),
        "bloodGroup": data.get("bloodGroup", "O-"),
        "units": units,
        "hospital": data.get("hospital", ""),
        "urgency": urgency,
        "contact": data.get("contact", ""),
        "message": f"{urgency_tag}: {data.get('bloodGroup')} needed at {data.get('hospital')} — {units_label}",
        "updatedAt": "Just now",
    }


# ---------------------------------------------------------------------------
# SQLAlchemy Fallback Models (used only if firebase-key.json is absent)
# ---------------------------------------------------------------------------
class Donor(db.Model):
    __tablename__ = "donors"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(120), nullable=False)
    age = db.Column(db.Integer, nullable=False, default=25)
    blood_group = db.Column(db.String(5), nullable=False)
    locality = db.Column(db.String(100), nullable=False)
    phone = db.Column(db.String(25), nullable=False)
    verified = db.Column(db.Boolean, nullable=False, default=True)
    last_donation_date = db.Column(db.Date, nullable=True)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    def to_dict(self, include_phone=False):
        payload = {
            "id": f"D-{self.id:03d}",
            "name": self.name,
            "age": self.age,
            "bloodGroup": self.blood_group,
            "locality": self.locality,
            "maskedPhone": mask_phone(self.phone),
            "verified": self.verified,
            "lastDonationDate": (
                self.last_donation_date.isoformat() if self.last_donation_date else None
            ),
        }
        if include_phone:
            payload["phone"] = self.phone
        return payload


class BloodBank(db.Model):
    __tablename__ = "blood_banks"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(160), nullable=False)
    address = db.Column(db.String(255), nullable=False)
    contact = db.Column(db.String(30), nullable=False)
    last_updated = db.Column(db.String(40), nullable=False, default="Just now")

    inventory_items = db.relationship(
        "BloodInventory", backref="bank", cascade="all, delete-orphan", lazy=True
    )

    def to_dict(self):
        inventory_map = {bg: 0 for bg in VALID_BLOOD_GROUPS}
        for item in self.inventory_items:
            inventory_map[item.blood_group] = item.units
        return {
            "id": f"BB-{self.id:02d}",
            "rawId": self.id,
            "name": self.name,
            "address": self.address,
            "contact": self.contact,
            "lastUpdated": self.last_updated,
            "inventory": inventory_map,
        }


class BloodInventory(db.Model):
    __tablename__ = "blood_inventory"
    __table_args__ = (
        db.UniqueConstraint("bank_id", "blood_group", name="uq_bank_blood_group"),
    )

    id = db.Column(db.Integer, primary_key=True)
    bank_id = db.Column(db.Integer, db.ForeignKey("blood_banks.id"), nullable=False)
    blood_group = db.Column(db.String(5), nullable=False)
    units = db.Column(db.Integer, nullable=False, default=0)


class EmergencyRequest(db.Model):
    __tablename__ = "emergency_requests"

    id = db.Column(db.Integer, primary_key=True)
    patient_name = db.Column(db.String(120), nullable=False)
    blood_group = db.Column(db.String(5), nullable=False)
    units = db.Column(db.Integer, nullable=False)
    hospital = db.Column(db.String(200), nullable=False)
    urgency = db.Column(db.String(60), nullable=False)
    contact = db.Column(db.String(30), nullable=False)
    is_active = db.Column(db.Boolean, nullable=False, default=True)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    def to_dict(self):
        return format_sos_payload(
            f"SOS-{self.id:04d}",
            {
                "patientName": self.patient_name,
                "bloodGroup": self.blood_group,
                "units": self.units,
                "hospital": self.hospital,
                "urgency": self.urgency,
                "contact": self.contact,
            },
        )


class HospitalAdmin(db.Model):
    __tablename__ = "hospital_admins"

    id = db.Column(db.Integer, primary_key=True)
    email = db.Column(db.String(160), unique=True, nullable=False)
    password_hash = db.Column(db.String(255), nullable=False)
    hospital_id = db.Column(db.Integer, db.ForeignKey("blood_banks.id"), nullable=False)
    hospital = db.relationship("BloodBank", lazy=True)

    def set_password(self, raw_password):
        self.password_hash = generate_password_hash(raw_password)

    def check_password(self, raw_password):
        return check_password_hash(self.password_hash, raw_password)


# ---------------------------------------------------------------------------
# Seed Data Definitions & Startup Seeding (Firestore + SQLite Fallback)
# ---------------------------------------------------------------------------
SEED_DONORS = [
    ("Aarav Sharma", 28, "O-", "KR Puram", "+91 98450 11223", True, "2026-08-10"),
    ("Priya Nair", 24, "A+", "Whitefield", "+91 98451 22334", True, None),
    ("Rohan Deshmukh", 31, "B+", "Indiranagar", "+91 98452 33445", True, "2026-11-20"),
    ("Sneha Kulkarni", 27, "O+", "Marathahalli", "+91 98453 44556", True, "2026-07-22"),
    ("Vikramaditya Rao", 35, "AB+", "Hebbal", "+91 98454 55667", False, "2026-06-15"),
    ("Meera Krishnan", 29, "A-", "Electronic City", "+91 98455 66778", True, "2026-10-15"),
    ("Karthik Reddy", 23, "O-", "Whitefield", "+91 98456 77889", True, None),
    ("Ananya Chatterjee", 30, "B-", "KR Puram", "+91 98457 88990", True, "2026-09-01"),
    ("Siddharth Menon", 33, "AB-", "Indiranagar", "+91 98458 99001", True, "2026-11-02"),
    ("Divya Hegde", 26, "O+", "Hebbal", "+91 98459 10112", False, "2026-05-19"),
    ("Arjun Malhotra", 34, "A+", "Marathahalli", "+91 98460 21223", True, "2026-10-28"),
    ("Nandini Iyer", 25, "B+", "Electronic City", "+91 98461 32334", True, "2026-08-28"),
    ("Kabir Verma", 29, "O-", "Indiranagar", "+91 98462 43445", True, "2026-04-03"),
    ("Pooja Bhatia", 22, "A-", "KR Puram", "+91 98463 54556", True, None),
]

SEED_BANKS = [
    (
        1,
        "Manipal Hospital Blood Bank - KR Puram",
        "Old Madras Rd, KR Puram, Bengaluru 560016",
        "+91 80 2502 4444",
        "Today, 12:05 AM",
        "admin.manipal@blooddonate.in",
        {"A+": 9, "A-": 3, "B+": 12, "B-": 2, "AB+": 6, "AB-": 1, "O+": 8, "O-": 0},
    ),
    (
        2,
        "Sri Sathya Sai Blood Center - Whitefield",
        "EPIP Area, Whitefield, Bengaluru 560066",
        "+91 80 2841 1500",
        "Today, 11:48 PM",
        "admin.sathyasai@blooddonate.in",
        {"A+": 14, "A-": 6, "B+": 7, "B-": 4, "AB+": 5, "AB-": 2, "O+": 11, "O-": 3},
    ),
    (
        3,
        "Lions Blood Bank - Indiranagar",
        "100 Feet Rd, HAL 2nd Stage, Indiranagar, Bengaluru 560038",
        "+91 80 2528 7766",
        "Today, 11:30 PM",
        "admin.lions@blooddonate.in",
        {"A+": 5, "A-": 1, "B+": 9, "B-": 3, "AB+": 4, "AB-": 0, "O+": 6, "O-": 2},
    ),
    (
        4,
        "Kempegowda Community Blood Bank - Hebbal",
        "Bellary Rd, Hebbal Kempapura, Bengaluru 560024",
        "+91 80 2362 9100",
        "Today, 11:15 PM",
        "admin.kempegowda@blooddonate.in",
        {"A+": 7, "A-": 2, "B+": 4, "B-": 1, "AB+": 8, "AB-": 3, "O+": 10, "O-": 1},
    ),
]


def seed_firestore_if_empty():
    if not firestore_db:
        return

    banks_ref = firestore_db.collection("blood_banks")
    if len(list(banks_ref.limit(1).stream())) == 0:
        for raw_id, name, addr, contact, updated, admin_email, inv in SEED_BANKS:
            doc_id = f"BB-{raw_id:02d}"
            banks_ref.document(doc_id).set(
                {
                    "id": doc_id,
                    "rawId": raw_id,
                    "name": name,
                    "address": addr,
                    "contact": contact,
                    "lastUpdated": updated,
                    "adminEmail": admin_email,
                    "inventory": inv,
                }
            )
        print("[Blood Donate Connect] Seeded 4 blood banks into Cloud Firestore.")

    donors_ref = firestore_db.collection("donors")
    if False and len(list(donors_ref.limit(1).stream())) == 0:
        for idx, (name, age, bg, loc, phone, verified, last_dt) in enumerate(SEED_DONORS, start=1):
            doc_id = f"D-{idx:03d}"
            donors_ref.document(doc_id).set(
                {
                    "id": doc_id,
                    "name": name,
                    "age": age,
                    "bloodGroup": bg,
                    "locality": loc,
                    "phone": phone,
                    "verified": verified,
                    "lastDonationDate": last_dt,
                    "createdAt": datetime.utcnow().isoformat(),
                }
            )
        print("[Blood Donate Connect] Seeded 14 donors into Cloud Firestore.")

    sos_ref = firestore_db.collection("emergency_requests")
    if len(list(sos_ref.limit(1).stream())) == 0:
        sos_ref.document("SOS-0001").set(
            {
                "patientName": "Emergency ICU Case",
                "bloodGroup": "O-",
                "units": 2,
                "hospital": "Manipal Hospital, KR Puram",
                "urgency": "Critical - Within 2 Hours",
                "contact": "+91 80 2502 4444",
                "isActive": True,
                "createdAt": datetime.utcnow().isoformat(),
            }
        )

    # Sync Hospital Staff accounts in Firebase Auth (non-fatal if Identity Platform isn't enabled yet)
    admin_pass = (
        os.environ.get("HOSPITAL_ADMIN_PASS")
        or os.environ.get("HOSPITAL_PASSCODE")
        or os.environ.get("ADMIN_SEED_PASSWORD")
        or "BloodConnect@2026"
    )
    for email, hosp_id in HOSPITAL_EMAIL_MAP.items():
        try:
            try:
                user = firebase_auth.get_user_by_email(email)
                firebase_auth.update_user(user.uid, password=admin_pass)
            except firebase_auth.UserNotFoundError:
                firebase_auth.create_user(email=email, password=admin_pass)
            print(f"[Blood Donate Connect] Synced Firebase Auth staff account: {email}")
        except Exception as exc:
            print(f"[Blood Donate Connect] Firebase Auth sync skipped for {email}: {exc}")


def seed_sqlite_if_empty():
    if Donor.query.count() == 0:
        for name, age, bg, loc, phone, verified, last_dt in SEED_DONORS:
            db.session.add(
                Donor(
                    name=name,
                    age=age,
                    blood_group=bg,
                    locality=loc,
                    phone=phone,
                    verified=verified,
                    last_donation_date=date.fromisoformat(last_dt) if last_dt else None,
                )
            )

    if BloodBank.query.count() == 0:
        for _, name, addr, contact, updated, _, inv in SEED_BANKS:
            bank = BloodBank(name=name, address=addr, contact=contact, last_updated=updated)
            db.session.add(bank)
            db.session.flush()
            for bg, units in inv.items():
                db.session.add(BloodInventory(bank_id=bank.id, blood_group=bg, units=units))

    admin_pass = (
        os.environ.get("HOSPITAL_ADMIN_PASS")
        or os.environ.get("HOSPITAL_PASSCODE")
        or os.environ.get("ADMIN_SEED_PASSWORD")
        or "BloodConnect@2026"
    )
    for email, hosp_id in HOSPITAL_EMAIL_MAP.items():
        admin = HospitalAdmin.query.filter_by(email=email).first()
        if admin:
            admin.password_hash = generate_password_hash(admin_pass)
            admin.hospital_id = hosp_id
        else:
            db.session.add(
                HospitalAdmin(
                    email=email,
                    hospital_id=hosp_id,
                    password_hash=generate_password_hash(admin_pass),
                )
            )

    if EmergencyRequest.query.count() == 0:
        db.session.add(
            EmergencyRequest(
                patient_name="Emergency ICU Case",
                blood_group="O-",
                units=2,
                hospital="Manipal Hospital, KR Puram",
                urgency="Critical - Within 2 Hours",
                contact="+91 80 2502 4444",
                is_active=True,
            )
        )

    db.session.commit()


# ---------------------------------------------------------------------------
# Auth Decorator & Error Handlers
# ---------------------------------------------------------------------------
def hospital_required(view_fn):
    """Require an authenticated hospital staff session matching the target hospital."""

    @wraps(view_fn)
    def wrapped(*args, **kwargs):
        session_hospital_id = session.get("hospital_id")
        if not session_hospital_id:
            return (
                jsonify({"error": "Unauthorized: Hospital staff authentication required."}),
                401,
            )

        data = request.get_json(silent=True) or {}
        target_raw = data.get("bankId") or data.get("hospitalId") or data.get("hospital_id")
        if target_raw is not None:
            clean_target = sanitize_text(target_raw, max_len=10).replace("BB-", "")
            if not clean_target.isdigit() or int(clean_target) != int(session_hospital_id):
                return (
                    jsonify({"error": "Unauthorized: Session hospital does not match requested hospital."}),
                    401,
                )

        return view_fn(*args, **kwargs)

    return wrapped


@app.errorhandler(429)
def handle_rate_limit(err):
    return (
        jsonify({"error": f"Rate limit exceeded: {err.description}. Please wait and try again."}),
        429,
    )


@app.errorhandler(CSRFError)
def handle_csrf_error(err):
    return jsonify({"error": f"CSRF validation failed: {err.description}"}), 400


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------
@app.route("/")
def index():
    return render_template("index.html")


@app.route("/api/kpis", methods=["GET"])
def get_kpis():
    today = date.today()
    if firestore_db:
        donors = [doc.to_dict() for doc in firestore_db.collection("donors").stream()]
        eligible_count = 0
        for d in donors:
            last_dt = d.get("lastDonationDate")
            if not last_dt:
                eligible_count += 1
            else:
                try:
                    if (today - date.fromisoformat(str(last_dt)[:10])).days >= COOLDOWN_DAYS:
                        eligible_count += 1
                except ValueError:
                    eligible_count += 1
        bank_count = len(list(firestore_db.collection("blood_banks").stream()))
        return jsonify(
            {
                "activeDonors": len(donors),
                "eligibleToday": eligible_count,
                "partnerBloodBanks": bank_count,
                "avgResponseTime": "< 18 mins",
            }
        )

    donors = Donor.query.all()
    eligible_count = sum(
        1
        for d in donors
        if d.last_donation_date is None or (today - d.last_donation_date).days >= COOLDOWN_DAYS
    )
    return jsonify(
        {
            "activeDonors": len(donors),
            "eligibleToday": eligible_count,
            "partnerBloodBanks": BloodBank.query.count(),
            "avgResponseTime": "< 18 mins",
        }
    )


@app.route("/api/donors", methods=["GET"])
def get_donors():
    if firestore_db:
        docs = (
            firestore_db.collection("donors")
            .order_by("createdAt", direction=firestore.Query.DESCENDING)
            .stream()
        )
        result = []
        for doc in docs:
            d = doc.to_dict()
            result.append(
                {
                    "id": d.get("id", doc.id),
                    "name": d.get("name", ""),
                    "age": d.get("age", 25),
                    "bloodGroup": d.get("bloodGroup", "O+"),
                    "locality": d.get("locality", ""),
                    "maskedPhone": mask_phone(d.get("phone", "")),
                    "verified": bool(d.get("verified", True)),
                    "lastDonationDate": d.get("lastDonationDate"),
                }
            )
        return jsonify(result)

    donors = Donor.query.order_by(Donor.id.desc()).all()
    return jsonify([d.to_dict(include_phone=False) for d in donors])


@app.route("/api/donors/<donor_ref>/contact", methods=["GET"])
@limiter.limit("15 per minute")
def reveal_donor_contact(donor_ref):
    clean_ref = sanitize_text(donor_ref, max_len=20)
    if firestore_db:
        doc = firestore_db.collection("donors").document(clean_ref).get()
        if not doc.exists:
            return jsonify({"error": "Donor not found"}), 404
        d = doc.to_dict()
        phone = d.get("phone", "")
        digits = re.sub(r"\D", "", phone)
        core10 = digits[-10:] if len(digits) >= 10 else digits
        return jsonify(
            {
                "id": d.get("id", doc.id),
                "name": d.get("name", ""),
                "phone": phone,
                "rawDigits10": core10,
                "telUri": f"tel:+{digits}" if digits.startswith("91") else f"tel:{digits}",
            }
        )

    clean_id = clean_ref.replace("D-", "")
    if not clean_id.isdigit():
        return jsonify({"error": "Invalid donor identifier"}), 400
    donor = db.session.get(Donor, int(clean_id))
    if not donor:
        return jsonify({"error": "Donor not found"}), 404
    digits = re.sub(r"\D", "", donor.phone)
    return jsonify(
        {
            "id": f"D-{donor.id:03d}",
            "name": donor.name,
            "phone": donor.phone,
            "telUri": f"tel:+{digits}" if digits.startswith("91") else f"tel:{digits}",
        }
    )


@app.route("/api/send-otp", methods=["POST"])
@limiter.limit("5 per minute")
def send_email_otp():
    data = request.get_json(silent=True) or {}
    email = sanitize_text(data.get("email", ""), max_len=160).lower()

    if not EMAIL_RE.match(email):
        return jsonify({"error": "Please enter a valid email address."}), 400

    smtp_email = os.environ.get("SMTP_EMAIL", "").strip()
    smtp_password = os.environ.get("SMTP_APP_PASSWORD", "").strip()
    if not smtp_email or not smtp_password:
        return jsonify({"error": "Email OTP service is not configured on the server."}), 503

    otp_code = f"{secrets.randbelow(900000) + 100000}"
    session["otp_data"] = {
        "email": email,
        "otp": otp_code,
        "expires_at": time.time() + 300,  # 5 minutes
    }
    session.pop("verified_donor_email", None)

    msg = EmailMessage()
    msg["Subject"] = "Blood Donate Connect — Your Donor Verification OTP"
    msg["From"] = smtp_email
    msg["To"] = email
    msg.set_content(
        f"Hello,\n\n"
        f"Your 6-digit OTP to verify your Blood Donate Connect donor registration is:\n\n"
        f"    {otp_code}\n\n"
        f"This code expires in 5 minutes. If you did not request this, please ignore this email.\n"
    )

    try:
        with smtplib.SMTP_SSL("smtp.gmail.com", 465, timeout=10) as server:
            server.login(smtp_email, smtp_password)
            server.send_message(msg)
    except Exception:
        return jsonify({"error": "Failed to send OTP email. Please verify SMTP settings and try again."}), 502

    return jsonify({"sent": True, "message": f"6-digit OTP sent to {email}"})


@app.route("/api/verify-otp", methods=["POST"])
@limiter.limit("10 per minute")
def verify_email_otp():
    data = request.get_json(silent=True) or {}
    email = sanitize_text(data.get("email", ""), max_len=160).lower()
    otp = sanitize_text(data.get("otp", ""), max_len=6)

    otp_data = session.get("otp_data")
    if not otp_data:
        return jsonify({"verified": False, "error": "No OTP found. Please request a new OTP."}), 400

    if time.time() > float(otp_data.get("expires_at", 0)):
        session.pop("otp_data", None)
        return jsonify({"verified": False, "error": "OTP has expired. Please request a new one."}), 400

    if otp_data.get("email") != email:
        return jsonify({"verified": False, "error": "Email does not match the OTP request."}), 400

    if not hmac.compare_digest(str(otp_data.get("otp", "")), otp):
        return jsonify({"verified": False, "error": "Invalid 6-digit OTP code."}), 400

    session.pop("otp_data", None)
    session["verified_donor_email"] = email
    return jsonify({"verified": True})


@app.route("/api/donors/register", methods=["POST"])
@limiter.limit("10 per hour")
def register_donor():
    data = request.get_json(silent=True) or {}
    name = sanitize_text(data.get("name", ""), max_len=120)
    age = data.get("age")
    blood_group = sanitize_text(data.get("bloodGroup", ""), max_len=5)
    locality = sanitize_text(data.get("locality", ""), max_len=100)
    last_date_raw = data.get("lastDonationDate")

    if len(name) < 2:
        return jsonify({"error": "Full name is required (at least 2 characters)."}), 400
    if not isinstance(age, int) or age < 18 or age > 65:
        return jsonify({"error": "Donor age must be between 18 and 65."}), 400
    if blood_group not in VALID_BLOOD_GROUPS:
        return jsonify({"error": "Invalid blood group."}), 400
    if locality not in VALID_LOCALITIES:
        return jsonify({"error": "Please select a valid locality."}), 400

    try:
        phone = normalize_indian_phone(data.get("phone", ""))
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    email = sanitize_text(data.get("email", ""), max_len=160).lower()
    if not EMAIL_RE.match(email):
        return jsonify({"error": "Please enter a valid email address."}), 400

    if session.get("verified_donor_email") != email:
        return jsonify({"error": "Email OTP verification is required before registering."}), 400

    parsed_date = None
    if last_date_raw:
        try:
            parsed_date = date.fromisoformat(sanitize_text(last_date_raw, max_len=10))
        except ValueError:
            return jsonify({"error": "Invalid lastDonationDate format (YYYY-MM-DD)."}), 400
        if parsed_date > date.today():
            return jsonify({"error": "Last donation date cannot be in the future."}), 400

    if firestore_db:
        doc_id = f"D-{int(datetime.utcnow().timestamp() * 1000) % 100000:05d}"
        iso_date = parsed_date.isoformat() if parsed_date else None
        firestore_db.collection("donors").document(doc_id).set(
            {
                "id": doc_id,
                "name": name,
                "age": age,
                "bloodGroup": blood_group,
                "locality": locality,
                "phone": phone,
                "email": email,
                "email_verified": True,
                "verified": True,
                "lastDonationDate": iso_date,
                "createdAt": datetime.utcnow().isoformat(),
            }
        )
        session.pop("verified_donor_email", None)
        return (
            jsonify(
                {
                    "id": doc_id,
                    "name": name,
                    "age": age,
                    "bloodGroup": blood_group,
                    "locality": locality,
                    "maskedPhone": mask_phone(phone),
                    "email_verified": True,
                    "verified": True,
                    "lastDonationDate": iso_date,
                }
            ),
            201,
        )

    donor = Donor(
        name=name,
        age=age,
        blood_group=blood_group,
        locality=locality,
        phone=phone,
        verified=True,
        last_donation_date=parsed_date,
    )
    db.session.add(donor)
    db.session.commit()
    return jsonify(donor.to_dict(include_phone=False)), 201


@app.route("/api/blood-banks", methods=["GET"])
def get_blood_banks():
    if firestore_db:
        docs = firestore_db.collection("blood_banks").order_by("rawId").stream()
        return jsonify([doc.to_dict() for doc in docs])

    banks = BloodBank.query.order_by(BloodBank.id.asc()).all()
    return jsonify([b.to_dict() for b in banks])


@app.route("/api/admin/session", methods=["GET"])
def admin_session_status():
    hospital_id = session.get("hospital_id")
    if not hospital_id:
        return jsonify({"authenticated": False})

    if firestore_db:
        doc = firestore_db.collection("blood_banks").document(f"BB-{int(hospital_id):02d}").get()
        if not doc.exists:
            session.clear()
            return jsonify({"authenticated": False})
        bank = doc.to_dict()
        return jsonify(
            {
                "authenticated": True,
                "email": session.get("admin_email"),
                "hospitalId": bank["id"],
                "rawHospitalId": bank["rawId"],
                "hospitalName": bank["name"],
            }
        )

    bank = db.session.get(BloodBank, int(hospital_id))
    if not bank:
        session.clear()
        return jsonify({"authenticated": False})
    return jsonify(
        {
            "authenticated": True,
            "email": session.get("admin_email"),
            "hospitalId": f"BB-{bank.id:02d}",
            "rawHospitalId": bank.id,
            "hospitalName": bank.name,
        }
    )


@app.route("/api/admin/login", methods=["POST"])
@limiter.limit("5 per minute")
def admin_login():
    data = request.get_json(silent=True) or {}
    email = sanitize_text(data.get("email", ""), max_len=160).lower()
    password = str(data.get("password", ""))

    if not email or not password:
        return jsonify({"error": "Email and password are required."}), 400

    hospital_id = None
    hospital_name = ""
    firebase_uid = None

    if FIREBASE_WEB_API_KEY and firestore_db:
        # Verify credentials directly with Firebase Auth REST API
        auth_url = (
            f"https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword"
            f"?key={FIREBASE_WEB_API_KEY}"
        )
        try:
            resp = requests.post(
                auth_url,
                json={"email": email, "password": password, "returnSecureToken": True},
                timeout=8,
            )
            if resp.status_code != 200:
                return jsonify({"error": "Invalid Firebase hospital staff credentials."}), 401

            auth_payload = resp.json()
            decoded = firebase_auth.verify_id_token(auth_payload["idToken"])
            firebase_uid = decoded.get("uid")
        except requests.RequestException:
            return jsonify({"error": "Authentication service unreachable. Please retry."}), 503
        except Exception:
            return jsonify({"error": "Invalid Firebase authentication token."}), 401

        # Map Firebase Auth user to their assigned hospital in Firestore
        matching_banks = list(
            firestore_db.collection("blood_banks")
            .where("adminEmail", "==", email)
            .limit(1)
            .stream()
        )
        if matching_banks:
            bank_data = matching_banks[0].to_dict()
            hospital_id = int(bank_data["rawId"])
            hospital_name = bank_data["name"]
        else:
            hospital_id = HOSPITAL_EMAIL_MAP.get(email, 1)
            bank_doc = (
                firestore_db.collection("blood_banks").document(f"BB-{hospital_id:02d}").get()
            )
            hospital_name = bank_doc.to_dict().get("name", "") if bank_doc.exists else ""
    else:
        admin = HospitalAdmin.query.filter_by(email=email).first()
        if not admin or not admin.check_password(password):
            return jsonify({"error": "Invalid hospital staff credentials."}), 401
        hospital_id = admin.hospital_id
        hospital_name = admin.hospital.name if admin.hospital else ""

    session.clear()
    session.permanent = True
    session["hospital_id"] = hospital_id
    session["admin_email"] = email
    if firebase_uid:
        session["firebase_uid"] = firebase_uid

    return jsonify(
        {
            "authenticated": True,
            "email": email,
            "hospitalId": f"BB-{hospital_id:02d}",
            "rawHospitalId": hospital_id,
            "hospitalName": hospital_name,
            "csrfToken": generate_csrf(),
        }
    )


@app.route("/api/admin/logout", methods=["POST"])
def admin_logout():
    session.clear()
    return jsonify({"authenticated": False, "csrfToken": generate_csrf()})


@app.route("/api/inventory/update", methods=["POST", "PUT", "PATCH"])
@hospital_required
def update_inventory():
    session_hospital_id = int(session.get("hospital_id"))
    data = request.get_json(silent=True) or {}
    bank_id_raw = sanitize_text(data.get("bankId", ""), max_len=10).replace("BB-", "")
    blood_group = sanitize_text(data.get("bloodGroup", ""), max_len=5)

    try:
        delta = int(data.get("delta", 0))
    except (TypeError, ValueError):
        return jsonify({"error": "Invalid stock delta."}), 400

    if not bank_id_raw.isdigit() or blood_group not in VALID_BLOOD_GROUPS:
        return jsonify({"error": "Invalid bankId or bloodGroup."}), 400

    requested_hospital_id = int(bank_id_raw)
    if session_hospital_id != requested_hospital_id:
        return jsonify({"error": "Unauthorized: Hospital mismatch."}), 401

    if firestore_db:
        doc_ref = firestore_db.collection("blood_banks").document(f"BB-{requested_hospital_id:02d}")
        doc = doc_ref.get()
        if not doc.exists:
            return jsonify({"error": "Blood bank not found."}), 404

        bank_data = doc.to_dict()
        inv = bank_data.get("inventory", {})
        inv[blood_group] = max(0, int(inv.get(blood_group, 0)) + delta)
        last_updated = datetime.now().strftime("%I:%M:%S %p")
        doc_ref.update({"inventory": inv, "lastUpdated": last_updated})
        bank_data["inventory"] = inv
        bank_data["lastUpdated"] = last_updated
        return jsonify(bank_data)

    bank = db.session.get(BloodBank, requested_hospital_id)
    if not bank:
        return jsonify({"error": "Blood bank not found."}), 404

    item = BloodInventory.query.filter_by(bank_id=bank.id, blood_group=blood_group).first()
    if not item:
        item = BloodInventory(bank_id=bank.id, blood_group=blood_group, units=0)
        db.session.add(item)

    item.units = max(0, item.units + delta)
    bank.last_updated = datetime.now().strftime("%I:%M:%S %p")
    db.session.commit()
    return jsonify(bank.to_dict())


@app.route("/api/sos", methods=["GET", "POST"])
@limiter.limit("3 per hour", methods=["POST"])
def handle_sos():
    if request.method == "GET":
        if firestore_db:
            docs = list(
                firestore_db.collection("emergency_requests")
                .where("isActive", "==", True)
                .limit(1)
                .stream()
            )
            if not docs:
                return jsonify({"error": "No active SOS request"}), 404
            return jsonify(format_sos_payload(docs[0].id, docs[0].to_dict()))

        latest = (
            EmergencyRequest.query.filter_by(is_active=True)
            .order_by(EmergencyRequest.id.desc())
            .first()
        )
        if not latest:
            return jsonify({"error": "No active SOS request"}), 404
        return jsonify(latest.to_dict())

    data = request.get_json(silent=True) or {}
    patient_name = sanitize_text(data.get("patientName", ""), max_len=120)
    blood_group = sanitize_text(data.get("bloodGroup", ""), max_len=5)
    hospital = sanitize_text(data.get("hospital", ""), max_len=200)
    urgency = sanitize_text(data.get("urgency", "Urgent - Today"), max_len=60)

    try:
        units = int(data.get("units", 1))
    except (TypeError, ValueError):
        return jsonify({"error": "Invalid units count."}), 400

    if len(patient_name) < 2:
        return jsonify({"error": "Patient name is required."}), 400
    if blood_group not in VALID_BLOOD_GROUPS:
        return jsonify({"error": "Invalid blood group."}), 400
    if units < 1 or units > 6:
        return jsonify({"error": "Units needed must be between 1 and 6."}), 400
    if len(hospital) < 3:
        return jsonify({"error": "Hospital name and area are required."}), 400
    if urgency not in VALID_URGENCIES:
        urgency = "Urgent - Today"

    try:
        contact = normalize_indian_phone(data.get("contact", ""))
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    if firestore_db:
        sos_ref = firestore_db.collection("emergency_requests")
        for active_doc in sos_ref.where("isActive", "==", True).stream():
            active_doc.reference.update({"isActive": False})

        doc_id = f"SOS-{int(datetime.utcnow().timestamp()) % 10000:04d}"
        payload = {
            "patientName": patient_name,
            "bloodGroup": blood_group,
            "units": units,
            "hospital": hospital,
            "urgency": urgency,
            "contact": contact,
            "isActive": True,
            "createdAt": datetime.utcnow().isoformat(),
        }
        sos_ref.document(doc_id).set(payload)
        return jsonify(format_sos_payload(doc_id, payload)), 201

    EmergencyRequest.query.filter_by(is_active=True).update({"is_active": False})
    sos = EmergencyRequest(
        patient_name=patient_name,
        blood_group=blood_group,
        units=units,
        hospital=hospital,
        urgency=urgency,
        contact=contact,
        is_active=True,
    )
    db.session.add(sos)
    db.session.commit()
    return jsonify(sos.to_dict()), 201


if firestore_db:
    seed_firestore_if_empty()
else:
    with app.app_context():
        db.create_all()
        seed_sqlite_if_empty()


if __name__ == "__main__":
    app.run(port=int(os.getenv("PORT", "5001")), debug=False)
