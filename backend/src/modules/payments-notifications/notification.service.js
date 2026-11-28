const supabase = require("../../config/supabase");
const delivery = require("../delivery/delivery.service");

/**
 * Notification Service
 * Encapsulates notification creation and event dispatching.
 */
class NotificationService {
  /**
   * Insert a notification record into Supabase
   * @param {Object} params
   * @param {string} params.userId - UUID of the recipient user
   * @param {string} params.title - Notification title
   * @param {string} params.message - Notification body text
   * @returns {Promise<Object>} Created notification record
   */
  async createNotification({ userId, title, message, kind = "event" }) {
    if (!userId || !title || !message) {
      console.warn("Notification skipped: Missing required parameters", { userId, title });
      return null;
    }

    try {
      const { data, error } = await supabase
        .from("notifications")
        .insert({
          user_id: userId,
          title: title.trim(),
          message: message.trim(),
          is_read: false
        })
        .select()
        .single();

      if (error) {
        console.error("Failed to insert notification:", error);
        return null;
      }

      // Email / SMS on top of the in-app notification (never blocks or fails the caller)
      delivery.deliverInBackground({ notificationId: data.notification_id, userId, title: data.title, message: data.message, kind });

      return data;
    } catch (err) {
      console.error("Error creating notification:", err);
      return null;
    }
  }

  /**
   * Dispatch notification when a customer creates a new booking
   * Recipient: Provider
   */
  async notifyNewBooking({ providerId, serviceName, bookingDate, bookingTime, customerName }) {
    return this.createNotification({
      userId: providerId,
      title: "New Booking Request",
      message: `You have received a new booking for "${serviceName}" from ${customerName || "a customer"} on ${bookingDate} at ${bookingTime}.`
    });
  }

  /**
   * Dispatch notification confirming a newly placed booking to the customer
   * Recipient: Customer
   */
  async notifyBookingCreated({ customerId, serviceName, bookingDate, bookingTime, totalAmount }) {
    return this.createNotification({
      userId: customerId,
      title: "Booking Submitted",
      message: `Your appointment for "${serviceName}" on ${bookingDate} at ${bookingTime} (₹${totalAmount}) has been placed. Provider has been notified.`
    });
  }

  /**
   * Dispatch notification when a provider accepts a booking
   * Recipient: Customer
   */
  async notifyBookingAccepted({ customerId, serviceName, bookingDate, providerName }) {
    return this.createNotification({
      userId: customerId,
      title: "Booking Accepted",
      message: `Great news! Your booking for "${serviceName}" on ${bookingDate} has been accepted by ${providerName || "the service provider"}. Please proceed to payment.`
    });
  }

  /**
   * Dispatch notification when a service booking is completed
   * Recipient: Customer
   */
  async notifyBookingCompleted({ customerId, serviceName, providerName }) {
    return this.createNotification({
      userId: customerId,
      title: "Booking Completed",
      message: `Your service "${serviceName}" has been marked as completed by ${providerName || "the provider"}. Thank you for using SkillNest!`
    });
  }

  /**
   * Dispatch notification when a provider declines a booking request
   * Recipient: Customer
   */
  async notifyBookingRejected({ customerId, serviceName, bookingDate, providerName }) {
    return this.createNotification({
      userId: customerId,
      title: "Booking Declined",
      message: `${providerName || "The provider"} couldn't take your booking for "${serviceName}" on ${bookingDate}. Try another time or another provider.`
    });
  }

  /**
   * Dispatch notification when a booking is cancelled
   * Recipient: the other party (whoever did not cancel)
   */
  async notifyBookingCancelled({ recipientId, serviceName, bookingDate, cancelledByName, reason, refundIssued }) {
    return this.createNotification({
      userId: recipientId,
      title: "Booking Cancelled",
      message: `The booking for "${serviceName}" on ${bookingDate} was cancelled by ${cancelledByName || "the other party"}.` +
        (reason ? ` Reason: "${reason}".` : "") +
        (refundIssued ? " A full refund has been issued to the customer." : "")
    });
  }

  /**
   * Dispatch notification when a payment attempt fails
   * Recipient: Customer
   */
  async notifyPaymentFailed({ customerId, serviceName, amount, reason }) {
    return this.createNotification({
      userId: customerId,
      title: "Payment Failed",
      message: `Your payment of ₹${Number(amount).toFixed(2)} for "${serviceName}" didn't go through${reason ? ` (${reason})` : ""}. You can retry from My Bookings.`
    });
  }

  /**
   * Dispatch notifications when a payment is refunded
   * Recipients: Customer & Provider
   */
  async notifyRefund({ customerId, providerId, serviceName, amount }) {
    const formattedAmount = Number(amount).toFixed(2);
    return Promise.all([
      this.createNotification({
        userId: customerId,
        title: "Refund Issued",
        message: `₹${formattedAmount} for "${serviceName}" has been refunded to your original payment method.`
      }),
      providerId
        ? this.createNotification({
            userId: providerId,
            title: "Payment Refunded",
            message: `The payment of ₹${formattedAmount} for "${serviceName}" was refunded to the customer.`
          })
        : null
    ]);
  }

  /**
   * Dispatch notifications when payment is successful
   * Recipients: Customer (receipt) & Provider (earning confirmation)
   */
  async notifyPaymentSuccess({ customerId, providerId, serviceName, amount, transactionId }) {
    const formattedAmount = Number(amount).toFixed(2);

    // Customer Notification
    const customerPromise = this.createNotification({
      userId: customerId,
      title: "Payment Successful",
      message: `Your payment of ₹${formattedAmount} for "${serviceName}" was successful. (Txn ID: ${transactionId}).`
    });

    // Provider Notification
    let providerPromise = Promise.resolve(null);
    if (providerId) {
      providerPromise = this.createNotification({
        userId: providerId,
        title: "Payment Received",
        message: `Customer payment of ₹${formattedAmount} for "${serviceName}" has been successfully completed. (Txn ID: ${transactionId}).`
      });
    }

    return Promise.all([customerPromise, providerPromise]);
  }
}

module.exports = new NotificationService();
