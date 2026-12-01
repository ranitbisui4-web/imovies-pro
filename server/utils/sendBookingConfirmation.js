const Notification = require("../models/Notification");
const { sendMail } = require("./mailer");

const sendSmsWebhookIfConfigured = async ({ phone, message, booking }) => {
  const webhookUrl = process.env.SMS_WEBHOOK_URL;
  if (!webhookUrl || !phone) return;

  try {
    await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        phone,
        message,
        bookingId: booking.bookingId,
      }),
    });
  } catch (err) {
    console.error("SMS webhook error:", err.message);
  }
};

const sendBookingConfirmation = async ({ booking, user, io }) => {
  if (!booking) return null;

  const recipientId = booking.user || user?._id || null;
  const seatsText = Array.isArray(booking.seats) ? booking.seats.join(", ") : "";
  const title = `Ticket Confirmed • ${booking.movieTitle}`;
  const message = `Booking ${booking.bookingId} confirmed for ${booking.movieTitle} at ${booking.theatreName} (${booking.showdate} ${booking.showtime}) • Seats: ${seatsText} • Paid: ₹${booking.totalPrice}.`;

  let notificationDoc = null;
  try {
    notificationDoc = await Notification.create({
      recipientRole: "user",
      recipientUser: recipientId,
      title,
      message,
      type: "booking_confirmed",
      isRead: false,
    });

    if (io && recipientId) {
      io.to(`user:${String(recipientId)}`).emit("notification:new", notificationDoc);
    }
  } catch (err) {
    console.error("In-app booking notification error:", err.message);
  }

  const recipientEmail = user?.email;
  if (recipientEmail) {
    try {
      await sendMail({
        to: recipientEmail,
        subject: `${title} (${booking.bookingId})`,
        text: message,
        html: `
          <div style="font-family: Arial, sans-serif; line-height: 1.5; color: #111827;">
            <h2 style="margin-bottom: 6px;">iMovies Pro — Ticket Confirmed</h2>
            <p><strong>Booking ID:</strong> ${booking.bookingId}</p>
            <p><strong>Movie:</strong> ${booking.movieTitle}</p>
            <p><strong>Theatre:</strong> ${booking.theatreName}</p>
            <p><strong>Showtime:</strong> ${booking.showdate} at ${booking.showtime}</p>
            <p><strong>Seats:</strong> ${seatsText}</p>
            <p><strong>Total Paid:</strong> ₹${booking.totalPrice} (${booking.paymentMethod || "ONLINE"})</p>
          </div>
        `,
      });
    } catch (err) {
      console.error("Booking confirmation email error:", err.message);
    }
  }

  await sendSmsWebhookIfConfigured({
    phone: user?.phone,
    message,
    booking,
  });

  return notificationDoc;
};

module.exports = { sendBookingConfirmation };