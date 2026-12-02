import type {ZodSchema} from 'zod';
import {ZodPipe} from './zod.pipe';
import {Body, Query} from '@nestjs/common';

export const ZodBody = (schema: ZodSchema) => Body(new ZodPipe(schema));
export const ZodQuery = (schema: ZodSchema) => Query(new ZodPipe(schema));
