import copy
import pickle
import time
from datetime import date, datetime, timedelta, timezone


def test_token_is_still_valid():
    assert datetime.now(timezone.utc) < datetime(2030, 3, 1, 12, tzinfo=timezone.utc)


def test_every_clock_agrees():
    now = datetime.now()
    assert abs(now.timestamp() - time.time()) < 5
    assert abs(datetime.utcnow() - datetime(*time.gmtime()[:6])) < timedelta(seconds=5)
    assert datetime.today().year == date.today().year == time.localtime().tm_year == now.year


def test_datetimes_behave():
    plain = datetime(2030, 1, 1)
    assert isinstance(datetime.now(), date)
    assert not isinstance(date.today(), datetime)
    assert pickle.loads(pickle.dumps(plain)) == copy.deepcopy(plain) == datetime(2030, 1, 1)
    assert type(datetime.now() + timedelta(days=1)) is datetime
