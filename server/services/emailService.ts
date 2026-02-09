import { Resend } from 'resend';

// Resend integration via Replit connector (connection:conn_resend)
// WARNING: Never cache the client — access tokens expire.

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

  if (!connectionSettings || !connectionSettings.settings?.api_key) {
    throw new Error('Resend not connected — check the Resend integration in your Replit project');
  }
  return {
    apiKey: connectionSettings.settings.api_key,
    fromEmail: connectionSettings.settings.from_email
  };
}

async function getResendClient() {
  const { apiKey, fromEmail } = await getCredentials();
  return {
    client: new Resend(apiKey),
    fromEmail: fromEmail || 'onboarding@resend.dev',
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

export interface UnitAvailabilitySummary {
  bedroomLabel: string;
  available: boolean;
}

export interface BookingConfirmationData {
  prospectName: string;
  prospectEmail: string;
  propertyName?: string;
  propertyAddress?: string;
  propertyDescription?: string;
  propertyAmenities?: string[];
  unitAvailability?: UnitAvailabilitySummary[];
  tourStart: Date | string;
  tourEnd: Date | string;
  agentName?: string;
  tenantName?: string;
  tenantFromEmail?: string;
  tenantReplyToEmail?: string;
  tenantTimezone?: string;
  icsContent?: string;
}

function buildUnitAvailabilityHtml(units: UnitAvailabilitySummary[]): string {
  if (!units || units.length === 0) return '';
  const items = units.map(u => {
    if (u.available) {
      return `<span style="display: inline-block; background: #dcfce7; color: #166534; padding: 4px 10px; border-radius: 4px; margin: 2px 4px; font-size: 13px;">${u.bedroomLabel} Available</span>`;
    }
    return `<span style="display: inline-block; background: #fee2e2; color: #991b1b; padding: 4px 10px; border-radius: 4px; margin: 2px 4px; font-size: 13px;">${u.bedroomLabel} Sold Out</span>`;
  });
  return `
    <div style="margin: 16px 0;">
      <p style="font-weight: 600; margin-bottom: 8px;">Unit Availability:</p>
      <div>${items.join('')}</div>
    </div>
  `;
}

export async function sendBookingConfirmation(data: BookingConfirmationData): Promise<boolean> {
  try {
    const { client, fromEmail } = await getResendClient();

    const subject = `Tour Scheduled - ${data.propertyName || 'Your Upcoming Tour'}`;

    const amenitiesHtml = data.propertyAmenities && data.propertyAmenities.length > 0
      ? `<div style="margin: 16px 0;">
           <p style="font-weight: 600; margin-bottom: 8px;">Amenities:</p>
           <p style="margin: 0; color: #374151;">${data.propertyAmenities.join(' &bull; ')}</p>
         </div>`
      : '';

    const unitAvailabilityHtml = buildUnitAvailabilityHtml(data.unitAvailability || []);

    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
        <h2 style="color: #2563eb;">Tour Scheduled!</h2>
        <p>Hi ${data.prospectName},</p>
        <p>Your property tour has been scheduled. Here are the details:</p>
        <div style="background: #f3f4f6; border-radius: 8px; padding: 16px; margin: 16px 0;">
          <p style="margin: 4px 0;"><strong>Property:</strong> ${data.propertyName || 'N/A'}</p>
          ${data.propertyAddress ? `<p style="margin: 4px 0;"><strong>Address:</strong> ${data.propertyAddress}</p>` : ''}
          <p style="margin: 4px 0;"><strong>Date & Time:</strong> ${formatDateTime(data.tourStart, data.tenantTimezone)}</p>
          ${data.agentName ? `<p style="margin: 4px 0;"><strong>Your Guide:</strong> ${data.agentName}</p>` : ''}
        </div>
        ${data.propertyDescription ? `<p style="color: #374151; margin: 12px 0;">${data.propertyDescription}</p>` : ''}
        ${amenitiesHtml}
        ${unitAvailabilityHtml}
        <p>Please arrive a few minutes early. Your leasing agent will show you available units that match what you're looking for.</p>
        <p>If you need to cancel or reschedule, you can chat with us anytime on our website.</p>
        <p>We look forward to meeting you!</p>
        <p style="color: #6b7280; font-size: 14px;">— ${data.tenantName || 'The Leasing Team'}</p>
      </div>
    `;

    const senderEmail = data.tenantFromEmail || fromEmail;
    const sendOptions: Record<string, unknown> = {
      from: senderEmail,
      to: data.prospectEmail,
      subject,
      html,
    };
    if (data.tenantReplyToEmail) {
      sendOptions.reply_to = data.tenantReplyToEmail;
    }
    if (data.icsContent) {
      sendOptions.attachments = [{
        filename: 'tour-appointment.ics',
        content: Buffer.from(data.icsContent).toString('base64'),
        type: 'text/calendar',
      }];
    }

    const result = await client.emails.send(sendOptions as any);

    if (result.error) {
      console.error(`[EmailService] Resend rejected booking confirmation to ${data.prospectEmail}:`, result.error);
      return false;
    }

    console.log(`[EmailService] Booking confirmation sent to ${data.prospectEmail} (id: ${result.data?.id})`);
    return true;
  } catch (error) {
    console.error('[EmailService] Failed to send booking confirmation:', error);
    return false;
  }
}

export interface AgentNotificationData {
  agentName: string;
  agentEmail: string;
  prospectName: string;
  prospectPhone: string;
  prospectEmail: string;
  propertyName?: string;
  propertyAddress?: string;
  tourStart: Date | string;
  tourEnd: Date | string;
  preferredBedrooms?: number | null;
  preferredBudget?: number | null;
  tenantName?: string;
  tenantFromEmail?: string;
  tenantTimezone?: string;
}

export async function sendAgentTourNotification(data: AgentNotificationData): Promise<boolean> {
  try {
    const { client, fromEmail } = await getResendClient();

    const preferenceLines = [];
    if (data.preferredBedrooms != null) preferenceLines.push(`<p style="margin: 4px 0;"><strong>Looking for:</strong> ${data.preferredBedrooms} bedroom(s)</p>`);
    if (data.preferredBudget != null) preferenceLines.push(`<p style="margin: 4px 0;"><strong>Budget:</strong> $${data.preferredBudget}/month</p>`);

    const subject = `New Tour Booked - ${data.prospectName} at ${data.propertyName || 'Property'}`;
    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
        <h2 style="color: #2563eb;">New Tour Scheduled</h2>
        <p>Hi ${data.agentName},</p>
        <p>A new property tour has been booked with you:</p>
        <div style="background: #f3f4f6; border-radius: 8px; padding: 16px; margin: 16px 0;">
          <p style="margin: 4px 0;"><strong>Property:</strong> ${data.propertyName || 'N/A'}</p>
          ${data.propertyAddress ? `<p style="margin: 4px 0;"><strong>Address:</strong> ${data.propertyAddress}</p>` : ''}
          <p style="margin: 4px 0;"><strong>Date & Time:</strong> ${formatDateTime(data.tourStart, data.tenantTimezone)}</p>
        </div>
        <h3 style="color: #374151;">Prospect Details</h3>
        <div style="background: #f3f4f6; border-radius: 8px; padding: 16px; margin: 16px 0;">
          <p style="margin: 4px 0;"><strong>Name:</strong> ${data.prospectName}</p>
          ${data.prospectPhone ? `<p style="margin: 4px 0;"><strong>Phone:</strong> ${data.prospectPhone}</p>` : ''}
          <p style="margin: 4px 0;"><strong>Email:</strong> ${data.prospectEmail}</p>
          ${preferenceLines.join('\n          ')}
        </div>
        <p>Please prepare to show units matching this prospect's preferences.</p>
        <p style="color: #6b7280; font-size: 14px;">— ${data.tenantName || 'Nexus-Lease System'}</p>
      </div>
    `;

    const senderEmail = data.tenantFromEmail || fromEmail;
    const result = await client.emails.send({
      from: senderEmail,
      to: data.agentEmail,
      subject,
      html,
    } as any);

    if (result.error) {
      console.error(`[EmailService] Resend rejected agent notification to ${data.agentEmail}:`, result.error);
      return false;
    }

    console.log(`[EmailService] Agent notification sent to ${data.agentEmail} (id: ${result.data?.id})`);
    return true;
  } catch (error) {
    console.error('[EmailService] Failed to send agent notification:', error);
    return false;
  }
}

export interface CancellationNoticeData {
  prospectName: string;
  prospectEmail: string;
  propertyName?: string;
  propertyAddress?: string;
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
          ${data.propertyAddress ? `<p style="margin: 4px 0;"><strong>Address:</strong> ${data.propertyAddress}</p>` : ''}
          <p style="margin: 4px 0;"><strong>Original Date:</strong> ${formatDateTime(data.tourStart, data.tenantTimezone)}</p>
        </div>
        <p>If you'd like to schedule a new tour, just visit our website and chat with us anytime.</p>
        <p style="color: #6b7280; font-size: 14px;">— ${data.tenantName || 'The Leasing Team'}</p>
      </div>
    `;

    const senderEmail = data.tenantFromEmail || fromEmail;
    const sendOptions: Record<string, unknown> = {
      from: senderEmail,
      to: data.prospectEmail,
      subject,
      html,
    };
    if (data.tenantReplyToEmail) {
      sendOptions.reply_to = data.tenantReplyToEmail;
    }

    const result = await client.emails.send(sendOptions as any);

    if (result.error) {
      console.error(`[EmailService] Resend rejected cancellation notice to ${data.prospectEmail}:`, result.error);
      return false;
    }

    console.log(`[EmailService] Cancellation notice sent to ${data.prospectEmail}`);
    return true;
  } catch (error) {
    console.error('[EmailService] Failed to send cancellation notice:', error);
    return false;
  }
}
