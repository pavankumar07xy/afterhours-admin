import type { Booking } from "@/lib/booking-reports";

export default function BookingDetails({ booking }: { booking: Booking }) {
  const appointment = booking.preferred_booking_at ? new Date(booking.preferred_booking_at) : null;
  const details = [
    ["Full name", booking.full_name],
    ["Email address", booking.email],
    ["Phone number", booking.phone || "Not provided"],
    ["Business", booking.business_name || "Not provided"],
    ["What we need", booking.service],
    ["Preferred contact method", booking.preferred_contact || "Not provided"],
    ["Preferred booking date (IST)", appointment?.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "long" }) || "Not provided"],
    ["Preferred booking time (IST)", appointment?.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" }) || "Not provided"],
    ["Tell us about your project", booking.project_description],
    ["Submitted (IST)", new Date(booking.created_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })],
    ["Status", booking.status.replace(/_/g, " ")],
  ];
  return (
    <dl className="grid gap-4 text-sm sm:grid-cols-2">
      {details.map(([label, value]) => (
        <div key={label} className={label === "Tell us about your project" ? "sm:col-span-2" : ""}>
          <dt className="text-xs text-[#aaa]">{label}</dt>
          <dd className="mt-1 whitespace-pre-wrap break-words font-medium">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
