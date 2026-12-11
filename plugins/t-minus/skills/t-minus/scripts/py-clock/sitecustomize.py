# t-minus time machine for Python apps. Standard library only.
#
# Moves the app's clock forward without changing the computer's clock, so a
# local copy of a live server (Django, Flask, FastAPI, a worker) can be checked
# at day 1, 7, 30 and 365 after launch. Python loads a file named
# sitecustomize.py from its path at start-up, so add this folder to PYTHONPATH:
#
#   PYTHONPATH=/path/to/py-clock python manage.py runserver 8001
#   (PowerShell: $env:PYTHONPATH="C:\path\to\py-clock"; python manage.py runserver 8001)
#
# The offset is read from the file named in TMINUS_CLOCK_FILE (default
# .t-minus/clock in the folder the app starts in). The file holds a number of
# days, for example "30" or "0.5". Change the file while the app runs to jump
# again: the new offset applies within a quarter of a second, and the app keeps
# its in-memory state. TMINUS_CLOCK_DAYS sets a fixed offset instead.
# TMINUS_CLOCK_QUIET=1 hides the start-up notice.
#
# What moves: time.time(), time.time_ns(), time.localtime(), time.gmtime(),
# time.ctime() and time.strftime() called without a time, datetime.now(),
# datetime.utcnow(), datetime.today() and date.today(), including Django's
# timezone.now(). What doesn't: time.monotonic() and timers, time inside the
# database (SQLite datetime('now'), Postgres NOW()), other processes, and code
# that ran before start-up. If the app already has its own sitecustomize.py,
# this one is not loaded: the start-up notice is then missing.

import datetime as _dt
import os
import sys
import time as _time

_FILE = os.environ.get('TMINUS_CLOCK_FILE') or os.path.join(os.getcwd(), '.t-minus', 'clock')
_FIXED = os.environ.get('TMINUS_CLOCK_DAYS')
_DAY = 86400.0
_real_time = _time.time
_real_time_ns = _time.time_ns
_real_localtime = _time.localtime
_real_gmtime = _time.gmtime
_real_ctime = _time.ctime
_real_strftime = _time.strftime
_cache = {'offset': 0.0, 'checked': -1.0}


def _read_days():
    if _FIXED is not None:
        return float(_FIXED)
    with open(_FILE, encoding='utf-8') as f:
        return float(f.read().strip())


def _offset():
    if _FIXED is not None:
        try:
            return float(_FIXED) * _DAY
        except ValueError:
            return 0.0
    now = _time.monotonic()
    if now - _cache['checked'] > 0.25:
        _cache['checked'] = now
        try:
            _cache['offset'] = _read_days() * _DAY
        except (OSError, ValueError):
            _cache['offset'] = 0.0
    return _cache['offset']


def time():
    return _real_time() + _offset()


def time_ns():
    return _real_time_ns() + int(_offset() * 1e9)


def localtime(secs=None):
    return _real_localtime(time() if secs is None else secs)


def gmtime(secs=None):
    return _real_gmtime(time() if secs is None else secs)


def ctime(secs=None):
    return _real_ctime(time() if secs is None else secs)


def strftime(fmt, t=None):
    return _real_strftime(fmt, localtime() if t is None else t)


_time.time = time
_time.time_ns = time_ns
_time.localtime = localtime
_time.gmtime = gmtime
_time.ctime = ctime
_time.strftime = strftime

_RealDatetime = _dt.datetime
_RealDate = _dt.date


class _Meta(type):
    # Dates made by C code or by the database driver are real datetime objects;
    # they must still pass isinstance checks against the shifted classes.
    def __instancecheck__(cls, obj):
        return isinstance(obj, cls._real)

    def __subclasscheck__(cls, sub):
        return issubclass(sub, cls._real)


class date(_RealDate, metaclass=_Meta):
    _real = _RealDate

    @classmethod
    def today(cls):
        return _RealDate.fromtimestamp(time())


class datetime(_RealDatetime, metaclass=_Meta):
    _real = _RealDatetime

    @classmethod
    def now(cls, tz=None):
        return _RealDatetime.fromtimestamp(time(), tz)

    @classmethod
    def utcnow(cls):
        return _RealDatetime.fromtimestamp(time(), _dt.timezone.utc).replace(tzinfo=None)

    @classmethod
    def today(cls):
        return _RealDatetime.fromtimestamp(time())


_dt.date = date
_dt.datetime = datetime

if os.environ.get('TMINUS_CLOCK_QUIET') != '1':
    try:
        _days = _read_days()
        _problem = ''
    except OSError:
        _days, _problem = 0, 'no clock file at ' + _FILE
    except ValueError:
        _days, _problem = 0, ('TMINUS_CLOCK_DAYS' if _FIXED is not None else 'the clock file ' + _FILE) + ' is empty or not a number'
    if _problem:
        print('[t-minus clock] ' + _problem + ', so app time is NOT shifted (0 days)', file=sys.stderr)
    else:
        print('[t-minus clock] app time is shifted by ' + str(_days) + ' day(s); edit ' + ('TMINUS_CLOCK_DAYS' if _FIXED is not None else _FILE) + ' to move it', file=sys.stderr)
