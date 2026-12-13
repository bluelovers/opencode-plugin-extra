import { Schema } from 'effect'

export type ISchemaAllowedInput = Schema.Struct<any> | Schema.Codec<any, any, any, any>

/**
 * 擷取 `Schema.Struct` 的 `Type` 成員，將 schema 結構轉為對應的 TypeScript 型別
 */
export type ISchemaToType<T extends ISchemaAllowedInput> = T["Type"]
