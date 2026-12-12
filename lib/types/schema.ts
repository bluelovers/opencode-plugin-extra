
import { Schema } from 'effect'

export type ISchemaToType<T extends Schema.Struct<any>> = T["Type"]
