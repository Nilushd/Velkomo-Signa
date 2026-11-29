/** Kinds of documents sent for e-signature. */
export const DOC_KINDS = { contract: "Contract", employment_letter: "Employment letter", policy: "Policy", other: "Document" } as const;
export type DocKind = keyof typeof DOC_KINDS;
