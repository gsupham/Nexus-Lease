import { Resend } from 'resend';

let connectionSettings: any;

async function getCredentials() {
  const hostname = process.env.REPLIT_CONNECTORS_HOSTNAME;
  const xReplitToken = process.env.REPL_IDENTITY
    ? 'repl ' + process.env.REPL_IDENTITY
    : process.env.WEB_REPL_RENEWAL
    ? 'depl ' + process.env.WEB_REPL_RENEWAL
    : null;

  if (!xReplitToken) {
    throw new Error('X_REPLIT_TOKEN not found for repl/depl');
  }

  connectionSettings = await fetch(
    'https://' + hostname + '/api/v2/connection?include_secrets=true&connector_names=resend',
    {
      headers: {
        'Accept': 'application/json',
        'X_REPLIT_TOKEN': xReplitToken
      }
    }
  ).then(res => res.json()).then(data => data.items?.[0]);

  if (!connectionSettings || (!connectionSettings.settings.api_key)) {
    throw new Error('Resend not connected');
  }
  return { apiKey: connectionSettings.settings.api_key, fromEmail: connectionSettings.settings.from_email };
}

async function getResendClient() {
  const { apiKey, fromEmail } = await getCredentials();
  return {
    client: new Resend(apiKey),
    fromEmail,
  };
}

function formatDateTime(date: Date | string, timezone?: string): string {
  const d = new Date(date);
  const options: Intl.DateTimeFormatOptions = {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  };
  if (timezone) {
    options.timeZone = timezone;
  }
  return d.toLocaleString('en-US', options);
}

export interface BookingConfirmationData {
  prospectName: string;
  prospectEmail: string;
  unitNumber?: string;
  propertyName?: string;
  propertyAddress?: string;
  tourStart: Date | string;
  tourEnd: Date | string;
  tenantName?: string;
  tenantFromEmail?: string;
  tenantReplyToEmail?: string;
  tenantTimezone?: string;
}

export async function sendBookingConfirmation(data: BookingConfirmationData): Promise<boolean> {
  try {
    const { client, fromEmail } = await getResendClient();

    const subject = `Tour Scheduled - ${data.propertyName || 'Your Upcoming Tour'}`;
    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
        <h2 style="color: #2563eb;">Tour Scheduled!</h2>
        <p>Hi ${data.prospectName},</p>
        <p>Your tour has been scheduled and your time slot is being held. Here are the details:</p>
        <div style="background: #f3f4f6; border-radius: 8px; padding: 16px; margin: 16px 0;">
          <p style="margin: 4px 0;"><strong>Property:</strong> ${data.propertyName || 'N/A'}</p>
          ${data.propertyAddress ? `<p style="margin: 4px 0;"><strong>Address:</strong> ${data.propertyAddress}</p>` : ''}
          <p style="margin: 4px 0;"><strong>Unit:</strong> ${data.unitNumber || 'N/A'}</p>
          <p style="margin: 4px 0;"><strong>Date & Time:</strong> ${formatDateTime(data.tourStart, data.tenantTimezone)}</p>
        </div>
        <p>Please arrive a few minutes early. If you need to cancel or reschedule, you can chat with us anytime on our website.</p>
        <p>We look forward to meeting you!</p>
        <p style="color: #6b7280; font-size: 14px;">— ${data.tenantName || 'The Leasing Team'}</p>
      </div>
    `;

    const senderEmail = data.tenantFromEmail || fromEmail || 'noreply@resend.dev';
    const sendOptions: Record<string, unknown> = {
      from: senderEmail,
      to: data.prospectEmail,
      subject,
      html,
    };
    if (data.tenantReplyToEmail) {
      sendOptions.reply_to = data.tenantReplyToEmail;
    }

    await client.emails.send(sendOptions as any);

    console.log(`[EmailService] Booking confirmation sent to ${data.prospectEmail}`);
    return true;
  } catch (error) {
    console.error('[EmailService] Failed to send booking confirmation:', error);
    return false;
  }
}

export interface CancellationNoticeData {
  prospectName: string;
  prospectEmail: string;
  unitNumber?: string;
  propertyName?: string;
  tourStart: Date | string;
  tenantName?: string;
  tenantFromEmail?: string;
  tenantReplyToEmail?: string;
  tenantTimezone?: string;
}

export async function sendCancellationNotice(data: CancellationNoticeData): Promise<boolean> {
  try {
    const { client, fromEmail } = await getResendClient();

    const subject = `Tour Cancelled - ${data.propertyName || 'Your Appointment'}`;
    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
        <h2 style="color: #dc2626;">Tour Cancelled</h2>
        <p>Hi ${data.prospectName},</p>
        <p>Your tour has been cancelled:</p>
        <div style="background: #f3f4f6; border-radius: 8px; padding: 16px; margin: 16px 0;">
          <p style="margin: 4px 0;"><strong>Property:</strong> ${data.propertyName || 'N/A'}</p>
          <p style="margin: 4px 0;"><strong>Unit:</strong> ${data.unitNumber || 'N/A'}</p>
          <p style="margin: 4px 0;"><strong>Original Date:</strong> ${formatDateTime(data.tourStart, data.tenantTimezone)}</p>
        </div>
        <p>If you'd like to schedule a new tour, just visit our website and chat with us anytime.</p>
        <p style="color: #6b7280; font-size: 14px;">— ${data.tenantName || 'The Leasing Team'}</p>
      </div>
    `;

    const senderEmail = data.tenantFromEmail || fromEmail || 'noreply@resend.dev';
    const sendOptions: Record<string, unknown> = {
      from: senderEmail,
      to: data.prospectEmail,
      subject,
      html,
    };
    if (data.tenantReplyToEmail) {
      sendOptions.reply_to = data.tenantReplyToEmail;
    }

    await client.emails.send(sendOptions as any);

    console.log(`[EmailService] Cancellation notice sent to ${data.prospectEmail}`);
    return true;
  } catch (error) {
    console.error('[EmailService] Failed to send cancellation notice:', error);
    return false;
  }
}
