import { DynamicStructuredTool } from '@langchain/core/tools';
import { z } from 'zod';
import { MemoryManager } from '../../memory/index.js';
import { formatToolResult } from '../types.js';

const memorySearchSchema = z.object({
  query: z.string().describe('Natural language query for memory recall.'),
});

export const memorySearchTool = new DynamicStructuredTool({
  name: 'memory_search',
  description:
    'Search persistent memory (MEMORY.md + daily logs + past conversation transcripts) with hybrid semantic + keyword retrieval.',
  schema: memorySearchSchema,
  func: async (input) => {
    const manager = await MemoryManager.get();
    if (!manager.isAvailable()) {
      return formatToolResult({
        results: [],
        disabled: true,
        error: manager.getUnavailableReason() ?? 'Memory search unavailable.',
      });
    }

    const results = await manager.search(input.query);
    return formatToolResult({
      results,
    });
  },
});
