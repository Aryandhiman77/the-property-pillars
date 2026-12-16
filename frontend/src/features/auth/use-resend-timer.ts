import {useEffect, useState} from "react";

export function useResendTimer() {
  const [until, setUntil] = useState(0);
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    if (!until) return;
    const timer = window.setInterval(() => {
      const remaining = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      setSeconds(remaining);
      if (!remaining) setUntil(0);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [until]);

  function start(duration: number) {
    setSeconds(duration);
    setUntil(duration ? Date.now() + duration * 1000 : 0);
  }
  return {seconds, start};
}
