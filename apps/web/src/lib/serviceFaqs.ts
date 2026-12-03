import type { Faq } from '../components/ServiceSections';

/** Short FAQs for the five core service pages. They match the answers on the home page: requests are confirmed by our team. */
export const SERVICE_FAQS: Record<string, Faq[]> = {
  'airport-transfers': [
    { q: 'Which airports do you serve?', a: 'Heathrow, Gatwick, Stansted and Luton, and you can name another airport in your request.' },
    { q: 'Do you track my flight?', a: 'We record your flight number and landing time with the booking, separate from the pickup time, so the office can plan around the real arrival.' },
    { q: 'What do the airport prices include?', a: 'Published rates are reference rates and are subject to VAT, car park and drop-off charges. Our team confirms the price for your journey.' }
  ],
  'business-travel': [
    { q: 'Can I book for a colleague or client?', a: 'Yes. Enter the passenger details when you book and choose that you are not travelling yourself.' },
    { q: 'Can I get receipts?', a: 'Receipts and invoices are available in your account once a booking is paid.' },
    { q: 'Do you offer company accounts?', a: 'Yes, arranged with our team. See Corporate Accounts or call us.' }
  ],
  weddings: [
    { q: 'Can you provide several cars for the wedding party?', a: 'Yes. Use the multi-vehicle booking to describe each car, passengers and times, or contact us and we will plan it with you.' },
    { q: 'How far ahead should I book?', a: 'As early as you can once your date is fixed. Availability is confirmed by our team for each request.' },
    { q: 'Can the car be decorated?', a: 'Ribbons can be arranged. Tell us what you would like when you enquire.' }
  ],
  events: [
    { q: 'Can you move large groups?', a: 'Yes, with several vehicles. Describe the plan in the event booking and our team confirms what we can provide.' },
    { q: 'What if the plan changes?', a: 'Send a change request from your account; we confirm any difference in price before it takes effect.' },
    { q: 'Can I get one quote for everything?', a: 'Yes. The event booking produces one quote covering every vehicle and leg.' }
  ],
  'hourly-hire': [
    { q: 'What is the minimum booking?', a: 'Hourly hire has a minimum number of hours, shown for each vehicle. The minimum does not apply to fixed airport transfers.' },
    { q: 'What happens if I go over my hours?', a: 'Excess hours are charged at the published excess-hour rate for your vehicle. Our team confirms this with your booking.' },
    { q: 'Can I go outside London?', a: 'Yes. Outside-London mileage is shown in the published rates and confirmed before you travel.' }
  ]
};
