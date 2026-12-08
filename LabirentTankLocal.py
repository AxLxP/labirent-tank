"""Labirent Tank - 2 players on one keyboard (plus up to 6 bots), free-for-all or teams.

Player 1: W A S D + F, player 2: arrow keys + Space (fire keys can be changed).
Run:  python LabirentTankLocal.py
(First time:  python -m pip install -r requirements.txt)
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))


def _wait():
    try:
        input("\nPress Enter to close / Kapatmak için Enter'a basın...")
    except Exception:
        pass


if __name__ == "__main__":
    if sys.version_info < (3, 9):
        print("Python 3.9 or newer is required (this is %s)." % sys.version.split()[0])
        print("Python 3.9 veya daha yenisi gerekli (bu: %s)." % sys.version.split()[0])
        _wait()
        sys.exit(1)
    try:
        import numpy  # noqa: F401
    except ImportError:
        print("The required numpy library is not installed. Run this once:")
        print("Gerekli numpy kütüphanesi kurulu değil. Bir kez şunu çalıştırın:")
        print("   python -m pip install -r requirements.txt")
        _wait()
        sys.exit(1)
    try:
        from labirent_tank.server import main
        main("local")
    except SystemExit:
        raise
    except BaseException:
        import traceback
        traceback.print_exc()
        _wait()
