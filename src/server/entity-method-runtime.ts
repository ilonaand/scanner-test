import 'server-only';
import {invokeEntityMethod,invokeParsedEntityMethod,type EntityMethod,type MethodInput,type MethodOutput,type ServerMethodContext,type EnvironmentContext} from '@gdmn/db-er/methods';
import type {z} from 'zod';
import {entityMethods} from '../generated/entity-methods.server';
export function invokeServerMethod<M extends EntityMethod<z.ZodType,z.ZodType,'server'>>(method:M,input:z.input<M['input']>,context:ServerMethodContext,initial?:MethodOutput<M>){return invokeEntityMethod(entityMethods,method,input,context as EnvironmentContext<M['environment']>,initial);}
export function invokeParsedServerMethod<M extends EntityMethod<z.ZodType,z.ZodType,'server'>>(method:M,input:MethodInput<M>,context:ServerMethodContext,initial?:MethodOutput<M>){return invokeParsedEntityMethod(entityMethods,method,input,context as EnvironmentContext<M['environment']>,initial);}
