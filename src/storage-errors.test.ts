import { expect, it } from "vitest";
import { isStorageQuotaError, storageErrorMessage } from "./storage-errors";
it("identifies actual quota errors separately from file-reference serialization failures", () => {
  expect(isStorageQuotaError(new DOMException("full", "QuotaExceededError"))).toBe(true);
  const cloneError = new DOMException("cannot clone handle", "DataCloneError");
  expect(isStorageQuotaError(cloneError)).toBe(false);
  expect(storageErrorMessage(cloneError)).toContain("DataCloneError");
  expect(storageErrorMessage(cloneError)).not.toContain("공간이 부족");
});
it.each(["QuotaExceededError", "SecurityError", "NotAllowedError", "ConstraintError", "UnknownError"])("retains the actual %s name for diagnosis", name => {
  expect(storageErrorMessage(new DOMException("detail", name))).toContain(name);
});
it("does not call an arbitrary application failure a quota or permission failure", () => {
  const message = storageErrorMessage(new Error("custom failure"));
  expect(message).toContain("custom failure");
  expect(message).not.toContain("공간이 부족");
});
