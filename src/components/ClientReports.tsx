"use client";

import { useState } from "react";
import BookingDetails from "@/components/BookingDetails";
import { bookingsInPeriod, groupBookingClients, indiaDate, type Booking, type ReportPeriod } from "@/lib/booking-reports";

export default function ClientReports({ bookings, initialPeriod = "month" }: { bookings: Booking[]; initialPeriod?: ReportPeriod }) {
  const [period, setPeriod] = useState<ReportPeriod>(initialPeriod);
  const [date, setDate] = useState(() => indiaDate(new Date()));
  const [search, setSearch] = useState("");
  const periodBookings = bookingsInPeriod(bookings, date, period);
  const groups = groupBookingClients(periodBookings);
  const matching = groups.filter(([, items]) => items.some((item) =>
    [item.full_name, item.email, item.phone, item.business_name, item.service, item.project_description]
      .join(" ").toLowerCase().includes(search.trim().toLowerCase())));

  return (
    <section className="space-y-5">
      <div className="panel space-y-4 p-5">
        <h2 className="text-xl font-bold">Weekly, monthly &amp; yearly clients</h2>
        <p className="text-sm text-[#aaa]">Clients who submitted bookings during the selected calendar period in IST. Weeks run Monday–Sunday. Each client is counted once per period; all their bookings in that period appear below.</p>
        <div className="flex flex-wrap gap-3">
          {(["week", "month", "year"] as const).map((value) => (
            <button key={value} type="button" aria-pressed={period === value}
              className={period === value ? "primary-button" : "secondary-button"}
              onClick={() => setPeriod(value)}>{value === "week" ? "WEEKLY" : value === "month" ? "MONTHLY" : "YEARLY"}</button>
          ))}
        </div>
        <label className="block text-sm text-[#aaa]">Choose a date within the {period}
          <input className="field mt-2 max-w-xs" type="date" value={date}
            onChange={(event) => { if (event.target.value) setDate(event.target.value); }} />
        </label>
        <input className="field" aria-label="Search client reports" placeholder="Search name, email, business or service..." value={search} onChange={(event) => setSearch(event.target.value)} />
        <p className="text-sm" role="status">{groups.length} clients · {periodBookings.length} bookings · {matching.length} clients matching search</p>
      </div>
      {matching.map(([key, items]) => (
        <article key={key} className="panel space-y-4 p-5">
          <h3 className="text-lg font-bold">{items[0].full_name} <span className="text-sm font-normal text-[#aaa]">· {items.length} bookings</span></h3>
          <p className="break-all text-sm text-[#aaa]">{items[0].email}</p>
          {items.map((booking) => (
            <details key={booking.id} className="rounded-xl border border-[#333] p-4">
              <summary className="cursor-pointer text-sm font-bold text-[#ff647f]">
                {booking.service} · {new Date(booking.created_at).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })} · View all details
              </summary>
              <div className="mt-4"><BookingDetails booking={booking} /></div>
            </details>
          ))}
        </article>
      ))}
      {matching.length === 0 && <p className="panel p-5 text-sm text-[#aaa]">No clients match this period and search.</p>}
    </section>
  );
}
