"""Creates the permanent signing key of the Android app, once, on the owner's own computer.

    python -m pip install cryptography
    python make_key.py

The files go to the folder LabirentTankKey in your home folder, never into the repository. Two of them hold
the values of the GitHub Secrets that .github/workflows/android.yml uses. Without this key no update can be
installed over an existing app, so keep a copy of the folder in a safe place.
"""
import base64
import datetime
import os
import secrets
import sys
from pathlib import Path

try:
    from cryptography import x509
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import rsa
    from cryptography.hazmat.primitives.serialization import pkcs12
    from cryptography.x509.oid import NameOID
except ImportError:
    sys.exit("Önce şunu çalıştır / First run:\n    python -m pip install cryptography")

ALIAS = "labirent-tank"


def main():
    folder = Path(sys.argv[1]) if len(sys.argv) > 1 else Path.home() / "LabirentTankKey"
    if folder.exists():
        sys.exit(f"Bu klasör zaten var, anahtara dokunulmadı / This folder already exists, the key was not touched:\n    {folder}")
    key = rsa.generate_private_key(public_exponent=65537, key_size=3072)
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "Labirent Tank")])
    now = datetime.datetime.now(datetime.timezone.utc)
    cert = (x509.CertificateBuilder().subject_name(name).issuer_name(name).public_key(key.public_key())
            .serial_number(x509.random_serial_number()).not_valid_before(now - datetime.timedelta(days=1))
            .not_valid_after(now + datetime.timedelta(days=365 * 50)).sign(key, hashes.SHA256()))
    password = secrets.token_urlsafe(24)
    store = pkcs12.serialize_key_and_certificates(ALIAS.encode(), key, cert, None,
                                                  serialization.BestAvailableEncryption(password.encode()))
    folder.mkdir(parents=True)
    (folder / "labirent-tank.p12").write_bytes(store)
    (folder / "ANDROID_KEYSTORE.txt").write_text(base64.b64encode(store).decode())
    (folder / "ANDROID_KEYSTORE_PASSWORD.txt").write_text(password)
    print(f"Hazır / Done:\n    {folder}")
    print("Bu klasörü yedekle, kimseyle paylaşma. / Back this folder up and share it with nobody.")
    if hasattr(os, "startfile") and len(sys.argv) < 2:
        os.startfile(folder)


if __name__ == "__main__":
    main()
