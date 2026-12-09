# Website assistant ("Ask a question")

In the chat window, an **Ask a question** button lets visitors type questions about the cars, services and journey prices, in any language. Answers come from Claude using only live data from our own system:

- `list_vehicles`: the active cars, seats, luggage, hourly rate.
- `get_quote`: the same price engine as the booking form (VAT included), shown as an estimate.
- `business_info`: phone, email, address, hours.

## Switch it on
1. Create an API key at console.anthropic.com (add a small credit balance and set a monthly spend limit there).
2. On Railway, API service, add `ANTHROPIC_API_KEY`. Redeploy. The button appears only when the key is set; with no key the chat is exactly as before.
3. Optional: `ASSISTANT_MODEL` (default `claude-haiku-5-5`, small and cheap) and `ASSISTANT_DAILY_LIMIT` (answers per day, default 500; after that visitors are told to call).

## Safety and cost
- Read-only: it cannot book, change, cancel, refund or see any account. It points to the booking chat and the office for those.
- Told never to invent a price, car or policy; it states prices are estimates. Pasted text and tool results are treated as information, not instructions.
- Each visitor is limited to 12 questions a minute; conversations are cut to the last 12 messages of 1000 characters; a daily cap bounds the bill.
- Nothing is stored by us and questions are not logged. The question text goes to Anthropic to be answered, so add a line about that to the privacy notice before switching it on.
- Policies (cancellation, fees) are not in its knowledge on purpose; it sends people to /terms and the office.

Files: `apps/api/src/assistant/*`, `apps/web/src/components/AskAssistant.tsx` (opened from `BookingChat.tsx`). Test: `tests/assistant.test.js`.

## Not built
Taking bookings by free text (the existing step-by-step chat does that safely), voice, and answering from the FAQ/terms pages. Say if you want any.
