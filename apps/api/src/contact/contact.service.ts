import {
  Injectable,
  BadRequestException,
  Logger
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { NotificationsService } from '../notifications/notifications.service';
import { CreateContactDto } from './dto/create-contact.dto';
import { ContactEnquiryResponseDto } from '@comfort-chauffeurs/contracts';

@Injectable()
export class ContactService {
  private readonly logger = new Logger(ContactService.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly notifications: NotificationsService
  ) {}

  private generateReference(): string {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
    return `CC-ENQ-${y}${m}${d}-${rand}`;
  }

  async createEnquiry(dto: CreateContactDto): Promise<ContactEnquiryResponseDto> {
    // 1. Abuse / Honeypot Check
    if (dto.honeypot && dto.honeypot.trim().length > 0) {
      this.logger.warn(`Honeypot triggered by submission from ${dto.email}`);
      // Return simulated success without database write
      return {
        reference: `CC-ENQ-${Date.now()}`,
        status: 'received',
        message:
          'Thank you. Your message has been received by Comfort Chauffeurs. We will contact you using the details provided.',
        submittedAt: new Date().toISOString()
      };
    }

    if (!dto.privacyAccepted) {
      throw new BadRequestException('You must acknowledge the privacy notice to proceed.');
    }

    const reference = this.generateReference();
    const submittedAt = new Date().toISOString();

    // 2. Atomic Transaction: Persist Enquiry + Outbox Record
    await this.db.transaction(async (client) => {
      const enquiryRes = await client.query(
        `INSERT INTO contact_enquiries (
          reference,
          name,
          email,
          phone,
          subject,
          message,
          privacy_version,
          status,
          submitted_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        RETURNING id`,
        [
          reference,
          dto.name,
          dto.email,
          dto.phone || null,
          dto.subject || null,
          dto.message, // Unicode & linebreaks preserved directly
          '2026-v1',
          'received',
          submittedAt
        ]
      );

      const enquiryId = enquiryRes.rows[0].id;
      const officeRecipient = process.env.CONTACT_TO_EMAIL || 'info@comfortchauffeur.com';
      const outboxEventKey = `contact-enquiry-${enquiryId}`;

      const emailPayload = {
        reference,
        type: 'contact_enquiry',
        senderName: dto.name,
        senderEmail: dto.email,
        senderPhone: dto.phone,
        subject: dto.subject || `Website Enquiry [${reference}]`,
        rawContent: dto.message,
        fullData: {
          reference,
          name: dto.name,
          email: dto.email,
          phone: dto.phone || 'Not provided',
          subject: dto.subject || 'None',
          message: dto.message,
          submittedAt
        },
        submittedAt
      };

      await client.query(
        `INSERT INTO email_outbox (
          event_key,
          associated_record_type,
          associated_record_id,
          template,
          recipient,
          reply_to,
          subject,
          payload,
          status
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          outboxEventKey,
          'contact_enquiry',
          enquiryId,
          'contact_office_notification',
          officeRecipient,
          dto.email,
          dto.subject
            ? `Website Enquiry [${reference}]: ${dto.subject}`
            : `Website Enquiry [${reference}] from ${dto.name}`,
          JSON.stringify(emailPayload),
          'pending'
        ]
      );

      // Queue Customer Contact Acknowledgment Email
      if (dto.email) {
        const customerOutboxEventKey = `contact-ack-${enquiryId}`;
        const ackPayload = {
          reference,
          type: 'contact_acknowledgement',
          senderName: 'Comfort Chauffeurs',
          senderEmail: process.env.EMAIL_FROM || 'info@comfortchauffeur.com',
          subject: `Enquiry Received [${reference}] - Comfort Chauffeurs`,
          rawContent: `Dear ${dto.name},\n\nThank you for reaching out to Comfort Chauffeurs. We have received your message (Reference: ${reference}).\n\nOur concierge team is reviewing your enquiry and will respond promptly.\n\nWarm regards,\nComfort Chauffeurs Team\ninfo@comfortchauffeur.com`,
          fullData: {
            reference,
            name: dto.name,
            subject: dto.subject,
            submittedAt
          },
          submittedAt
        };

        await client.query(
          `INSERT INTO email_outbox (
            event_key,
            associated_record_type,
            associated_record_id,
            template,
            recipient,
            reply_to,
            subject,
            payload,
            status
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [
            customerOutboxEventKey,
            'contact_enquiry',
            enquiryId,
            'contact_acknowledgement',
            dto.email,
            process.env.EMAIL_FROM || 'info@comfortchauffeur.com',
            `Thank you for contacting Comfort Chauffeurs [${reference}]`,
            JSON.stringify(ackPayload),
            'pending'
          ]
        );
      }
    });

    this.logger.log(`Created contact enquiry ${reference} successfully`);

    this.notifications
      .notifyRoles(
        {
          title: 'New website enquiry',
          body: `${dto.name}: ${(dto.subject || dto.message || '').replace(/\s+/g, ' ').slice(0, 140)}`,
          category: 'alert',
          reference,
          route: '/(admin)/enquiries'
        },
        ['admin', 'operations', 'customer_support']
      )
      .catch(() => undefined);

    return {
      reference,
      status: 'received',
      message:
        'Thank you. Your message has been received by Comfort Chauffeurs. We will contact you using the details provided.',
      submittedAt
    };
  }
}
