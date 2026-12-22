"""Loaded into every Python process of the test command through PYTHONPATH."""

import os
import sys


def shift_clock(offset_ms):
    import ctypes
    import datetime
    import gc
    import time

    offset_ns = offset_ms * 1_000_000
    real_time_ns = time.time_ns

    def time_ns():
        return real_time_ns() + offset_ns

    def now():
        return time_ns() / 1e9

    def default_to_now(function):
        return lambda seconds=None: function(now() if seconds is None else seconds)

    real_strftime, real_asctime = time.strftime, time.asctime
    time.time_ns = time_ns
    time.time = now
    time.gmtime = default_to_now(time.gmtime)
    time.localtime = default_to_now(time.localtime)
    time.ctime = default_to_now(time.ctime)
    time.strftime = lambda fmt, t=None: real_strftime(fmt, time.localtime() if t is None else t)
    time.asctime = lambda t=None: real_asctime(time.localtime() if t is None else t)

    def datetime_now(cls, tz=None):
        return cls.fromtimestamp(now(), tz)

    def datetime_utcnow(cls):
        return cls.fromtimestamp(now(), datetime.timezone.utc).replace(tzinfo=None)

    # Patched in place: a subclass would break isinstance checks, pickling, and
    # libraries such as freezegun that subclass datetime with their own metaclass.
    methods = gc.get_referents(datetime.datetime.__dict__)[0]
    methods["now"] = classmethod(datetime_now)
    methods["utcnow"] = classmethod(datetime_utcnow)
    ctypes.pythonapi.PyType_Modified(ctypes.py_object(datetime.datetime))


def load_shadowed_sitecustomize():
    """Run the environment's own sitecustomize, which this file hides."""
    here = os.path.dirname(os.path.abspath(__file__))
    sys.path[:] = [p for p in sys.path if os.path.abspath(p or ".") != here]
    this_module = sys.modules.pop("sitecustomize")
    try:
        import sitecustomize  # noqa: F401
    except ImportError as error:
        if error.name != "sitecustomize":
            raise
    finally:
        sys.modules.setdefault("sitecustomize", this_module)


if "BESTBEFORE_OFFSET_MS" in os.environ:
    shift_clock(int(os.environ["BESTBEFORE_OFFSET_MS"]))
    with open(os.environ["BESTBEFORE_SEEN"], "a", encoding="utf-8") as seen:
        seen.write("python\n")

load_shadowed_sitecustomize()
