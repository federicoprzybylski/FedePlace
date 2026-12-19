import { useEffect, useState } from "react";
import CalendarDesktop from "./CalendarFeature";
import CalendarMobile from "./CalendarMobile";

// Celular (o ventana muy angosta). El calendario de PC queda exactamente como estaba.
const PHONE = "(max-width: 720px), (max-width: 900px) and (pointer: coarse)";

function useIsPhone(): boolean {
  const [phone, setPhone] = useState(() => window.matchMedia(PHONE).matches);
  useEffect(() => {
    const mq = window.matchMedia(PHONE);
    const on = () => setPhone(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return phone;
}

export default function CalendarRoot() {
  return useIsPhone() ? <CalendarMobile /> : <CalendarDesktop />;
}
