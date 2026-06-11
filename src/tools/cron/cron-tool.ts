import { DynamicStructuredTool } from '@langchain/core/tools';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { loadCronStore, saveCronStore } from '../../cron/store.js';
import { computeNextRunAtMs } from '../../cron/schedule.js';
import { executeCronJob } from '../../cron/executor.js';
import type { CronJob, CronSchedule } from '../../cron/types.js';

const scheduleSchema = z.union([
  z.object({
    kind: z.enum(['at']),
    at: z.string().describe('ISO-8601 timestamp for one-shot execution'),
  }),
  z.object({
    kind: z.enum(['every']),
    everyMs: z.number().min(60000).describe('Interval in milliseconds (minimum 60000 = 1 minute)'),
    anchorMs: z.number().optional().describe('Optional anchor timestamp in ms'),
  }),
  z.object({
    kind: z.enum(['cron']),
    expr: z.string().describe('Cron expression (5 or 6 fields)'),
    tz: z.string().optional().describe('IANA timezone (default: system timezone)'),
  }),
]);

const cronToolSchema = z.object({
  action: z.enum(['list', 'add', 'update', 'remove', 'run']),
  name: z.string().optional().describe('Human-readable job name (required for add)'),
  description: z.string().optional().describe('Optional description'),
  schedule: scheduleSchema.optional().describe('Schedule configuration (required for add)'),
  message: z.string().optional().describe('Agent prompt for the job (required for add)'),
  model: z.string().optional().describe('Optional model override for job execution'),
  modelProvider: z.string().optional().describe('Optional model provider override'),
  fulfillment: z
    .enum(['keep', 'once', 'ask'])
    .optional()
    .describe('Fulfillment mode (default: keep)'),
  jobId: z.string().optional().describe('Job ID (required for update/remove/run)'),
  enabled: z.boolean().optional().describe('Enable/disable a job (for update)'),
});

export const cronTool = new DynamicStructuredTool({
  name: 'cron',
  description: 'Create, list, update, remove, or run scheduled jobs.',
  schema: cronToolSchema,
  func: async (input) => {
    switch (input.action) {
      case 'list': {
        const store = loadCronStore();
        if (store.jobs.length === 0) return 'No scheduled jobs.';
        return store.jobs.map(formatJobSummary).join('\n\n');
      }

      case 'add': {
        if (!input.name) return 'Error: name is required for add.';
        if (!input.schedule) return 'Error: schedule is required for add.';
        if (!input.message) return 'Error: message is required for add.';

        const store = loadCronStore();
        const now = Date.now();
        const id = randomBytes(8).toString('hex');
        const schedule = input.schedule as CronSchedule;

        const nextRunAtMs = computeNextRunAtMs(schedule, now);
        if (nextRunAtMs === undefined && schedule.kind === 'at') {
          return 'Error: the specified time is in the past.';
        }

        const job: CronJob = {
          id,
          name: input.name,
          description: input.description,
          enabled: true,
          createdAtMs: now,
          updatedAtMs: now,
          schedule,
          payload: {
            message: input.message,
            model: input.model,
            modelProvider: input.modelProvider,
          },
          fulfillment: input.fulfillment ?? 'keep',
          state: {
            nextRunAtMs,
            consecutiveErrors: 0,
            scheduleErrorCount: 0,
          },
        };

        store.jobs.push(job);
        saveCronStore(store);

        const nextStr = nextRunAtMs ? new Date(nextRunAtMs).toISOString() : 'pending';
        return `Created job "${job.name}" (id: ${job.id}, fulfillment: ${job.fulfillment}). Next run: ${nextStr}`;
      }

      case 'update': {
        if (!input.jobId) return 'Error: jobId is required for update.';

        const store = loadCronStore();
        const job = store.jobs.find((j) => j.id === input.jobId);
        if (!job) return `Error: job ${input.jobId} not found.`;

        if (input.name !== undefined) job.name = input.name;
        if (input.description !== undefined) job.description = input.description;
        if (input.schedule !== undefined) {
          job.schedule = input.schedule as CronSchedule;
          job.state.nextRunAtMs = computeNextRunAtMs(job.schedule, Date.now());
          job.state.scheduleErrorCount = 0;
        }
        if (input.message !== undefined) job.payload.message = input.message;
        if (input.model !== undefined) job.payload.model = input.model;
        if (input.modelProvider !== undefined) job.payload.modelProvider = input.modelProvider;
        if (input.fulfillment !== undefined) job.fulfillment = input.fulfillment;
        if (input.enabled !== undefined) {
          job.enabled = input.enabled;
          if (input.enabled && !job.state.nextRunAtMs) {
            job.state.nextRunAtMs = computeNextRunAtMs(job.schedule, Date.now());
          }
          if (input.enabled) {
            job.state.consecutiveErrors = 0;
            job.state.scheduleErrorCount = 0;
          }
        }

        job.updatedAtMs = Date.now();
        saveCronStore(store);
        return `Updated job "${job.name}" (id: ${job.id}).`;
      }

      case 'remove': {
        if (!input.jobId) return 'Error: jobId is required for remove.';

        const store = loadCronStore();
        const idx = store.jobs.findIndex((j) => j.id === input.jobId);
        if (idx === -1) return `Error: job ${input.jobId} not found.`;

        const removed = store.jobs.splice(idx, 1)[0];
        saveCronStore(store);
        return `Removed job "${removed.name}" (id: ${removed.id}).`;
      }

      case 'run': {
        if (!input.jobId) return 'Error: jobId is required for run.';

        const store = loadCronStore();
        const job = store.jobs.find((j) => j.id === input.jobId);
        if (!job) return `Error: job ${input.jobId} not found.`;

        await executeCronJob(job, store, {});
        return `Job "${job.name}" executed. Status: ${job.state.lastRunStatus ?? 'unknown'}`;
      }

      default:
        return 'Unknown action. Use list, add, update, remove, or run.';
    }
  },
});

function formatSchedule(schedule: CronSchedule): string {
  switch (schedule.kind) {
    case 'at':
      return `one-shot at ${schedule.at}`;
    case 'every': {
      const secs = Math.round(schedule.everyMs / 1000);
      if (secs >= 3600) return `every ${Math.round(secs / 3600)}h`;
      if (secs >= 60) return `every ${Math.round(secs / 60)}m`;
      return `every ${secs}s`;
    }
    case 'cron':
      return `${schedule.expr}${schedule.tz ? ` (${schedule.tz})` : ''}`;
  }
}

function formatJobSummary(job: CronJob): string {
  const status = job.enabled ? 'enabled' : 'DISABLED';
  const nextRun = job.state.nextRunAtMs ? new Date(job.state.nextRunAtMs).toISOString() : 'none';
  const lastRun = job.state.lastRunAtMs ? new Date(job.state.lastRunAtMs).toISOString() : 'never';
  const lines = [
    `**${job.name}** (${job.id}) [${status}]`,
    `  Schedule: ${formatSchedule(job.schedule)}`,
    `  Fulfillment: ${job.fulfillment}`,
    `  Next run: ${nextRun}`,
    `  Last run: ${lastRun} (${job.state.lastRunStatus ?? 'never'})`,
  ];
  if (job.state.consecutiveErrors > 0) {
    lines.push(`  Errors: ${job.state.consecutiveErrors} consecutive`);
  }
  if (job.description) {
    lines.push(`  Description: ${job.description}`);
  }
  return lines.join('\n');
}
