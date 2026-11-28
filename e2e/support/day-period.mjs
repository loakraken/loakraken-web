// An engine whose locale data writes the Korean day period as 'AM' / 'PM' (one WebKit build did: the server's Node
// wrote '오전 5:22', that WebKit 'AM 5:22', and React threw the character page's HTML away, hydration error #418,
// web #2017 CI). Installed before the page's own scripts, so its first client render uses it; the server is untouched.
export const fakeEnglishDayPeriod = (page) =>
  page.addInitScript(() => {
    const swap = (s) => (typeof s === "string" ? s.replace(/오전/g, "AM").replace(/오후/g, "PM") : s);
    const proto = Intl.DateTimeFormat.prototype;
    const format = Object.getOwnPropertyDescriptor(proto, "format").get;
    Object.defineProperty(proto, "format", {
      configurable: true,
      get() {
        const f = format.call(this);
        return (date) => swap(f(date));
      },
    });
    const toParts = proto.formatToParts;
    proto.formatToParts = function (date) {
      return toParts.call(this, date).map((p) => (p.type === "dayPeriod" ? { ...p, value: swap(p.value) } : p));
    };
    for (const name of ["toLocaleString", "toLocaleTimeString"]) {
      const original = Date.prototype[name];
      Date.prototype[name] = function (...args) {
        return swap(original.apply(this, args));
      };
    }
  });
