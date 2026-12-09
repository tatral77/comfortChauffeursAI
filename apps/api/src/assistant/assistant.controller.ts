import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../auth/public.decorator';
import { AssistantService } from './assistant.service';

@Controller()
export class AssistantController {
  constructor(private readonly assistant: AssistantService) {}

  /** Lets the website know whether to offer the "Ask a question" option. */
  @Public()
  @Get(['assistant/status', 'api/v1/assistant/status'])
  status() {
    return { available: this.assistant.available };
  }

  @Public()
  @Throttle({ default: { limit: 12, ttl: 60_000 } })
  @HttpCode(200)
  @Post(['assistant/ask', 'api/v1/assistant/ask'])
  ask(@Body() body: { messages?: unknown }) {
    return this.assistant.ask(body?.messages);
  }
}
