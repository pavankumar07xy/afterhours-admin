export type Booking = {
  id: string;
  user_id: string | null;
  full_name: string;
  email: string;
  phone: string | null;
  business_name: string | null;
  service: string;
  preferred_contact: string;
  status: string;
  project_description: string;
  preferred_booking_at: string | null;
  created_at: string;
};

export type ReportPeriod = "week" | "month" | "year";

export function indiaDate(value: Date) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(value);
}

export function periodBounds(date: string, period: ReportPeriod) {
  const [year, month, day] = date.split("-").map(Number);
  const start = new Date(Date.UTC(year, month - 1, day));
  const end = new Date(start);
  if (period === "week") {
    start.setUTCDate(start.getUTCDate() - (start.getUTCDay() + 6) % 7);
    end.setTime(start.getTime());
    end.setUTCDate(end.getUTCDate() + 7);
  } else if (period === "month") {
    start.setUTCDate(1);
    end.setUTCDate(1);
    end.setUTCMonth(end.getUTCMonth() + 1);
  } else {
    start.setUTCMonth(0, 1);
    end.setUTCMonth(0, 1);
    end.setUTCFullYear(end.getUTCFullYear() + 1);
  }
  // Calendar boundaries in IST, independent of the browser timezone.
  return { start: start.getTime() - 330 * 60000, end: end.getTime() - 330 * 60000 };
}

export function bookingsInPeriod(bookings: Booking[], date: string, period: ReportPeriod) {
  const { start, end } = periodBounds(date, period);
  return bookings.filter((booking) => {
    const time = Date.parse(booking.created_at);
    return time >= start && time < end;
  });
}

export function groupBookingClients(bookings: Booking[]) {
  const groups = new Map<string, Booking[]>();
  for (const booking of bookings) {
    const key = booking.user_id || booking.email.trim().toLowerCase() || booking.id;
    groups.set(key, [...(groups.get(key) ?? []), booking]);
  }
  return [...groups.entries()];
}
