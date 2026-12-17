import type { OperationHandler } from '../../common/contracts/operation-handler';
import { Controller, Get, Param, ParseUUIDPipe, Query, Req } from '@nestjs/common';
import { Roles } from '../../common/guards/session.guard';
import type { AuthRequest } from '../auth/auth.types';
import { ResultsService } from './results.service';
import { ListResultsDto } from './dto/list-results.dto';
// Contract only: no route decorators, registration or success responses in Step 1.
export interface ResultsControllerContract {
  readonly handle: OperationHandler;
}
@Roles('STUDENT')
@Controller()
export class ResultsController {
  constructor(private readonly service: ResultsService) {}
  @Get('student/results')
  async list(@Req() req: AuthRequest, @Query() query: ListResultsDto) {
    const result = await this.service.list(req.identity!.student!.id, query);
    req.serverNow = result.now;
    return result.data;
  }
  @Get(['results/:attemptId', 'student/attempts/:attemptId/result'])
  async get(@Req() req: AuthRequest, @Param('attemptId', ParseUUIDPipe) id: string) {
    const result = await this.service.get(req.identity!.student!.id, id);
    req.serverNow = result.now;
    return result.data;
  }
}
