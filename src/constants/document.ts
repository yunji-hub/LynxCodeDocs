export const DOCUMENT_NAME_MAX_LENGTH = 50;

export const normalizeDocumentName = (name: string = ''): string => {
  return name.slice(0, DOCUMENT_NAME_MAX_LENGTH);
};
