import type { IOpenCodeToolError } from '@/types/opencode';
import { asRecordEnsure } from '@/effective-value/effective-value';

/** 只有 `Tool.Error` 可改寫為帶規則說明的拒絕；純拒絕 (Plain Rejection) 必須原樣上拋以結束 step */
export const isToolError = (value: unknown): value is IOpenCodeToolError => asRecordEnsure<IOpenCodeToolError>(value)["_tag"] === "Tool.Error"