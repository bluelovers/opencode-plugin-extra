import { Schema } from 'effect'

/**
 * 擷取 `Schema.Struct` 的 `Type` 成員，將 schema 結構轉為對應的 TypeScript 型別
 */
export type ISchemaToType<T extends Schema.Struct<any>> = T["Type"]
