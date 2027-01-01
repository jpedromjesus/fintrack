"""A page whose clock starts at a chosen moment and runs on from there, for tests whose records belong to a fixed date."""
import datetime, time

def starts_at(*when):
    off = int(1000 * (datetime.datetime(*when).timestamp() - time.time()))
    return ("(() => { const off = %d, D = Date; window.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(D.now() + off); }"
            " static now() { return D.now() + off; } }; })();") % off
