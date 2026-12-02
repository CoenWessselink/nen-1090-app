import { expect, it, vi } from "vitest";
import { uploadPending, type UploadEntry } from "@/features/mobile/uploadQueue";
it("retries only failed uploads and retains completed files", async () => {
  const a = new File(["a"], "a.jpg", { type: "image/jpeg" });
  const b = new File(["b"], "b.jpg", { type: "image/jpeg" });
  const entries: UploadEntry[] = [
    { key: "a", file: a, state: "pending" },
    { key: "b", file: b, state: "pending" },
  ];
  const upload = vi
    .fn()
    .mockResolvedValueOnce({ id: "photo-a" })
    .mockRejectedValueOnce(new Error("Connection lost"))
    .mockResolvedValueOnce({ id: "photo-b" });
  const first = await uploadPending(entries, upload);
  expect(first.map((entry) => entry.state)).toEqual(["done", "failed"]);
  const second = await uploadPending(first, upload);
  expect(second.map((entry) => entry.state)).toEqual(["done", "done"]);
  expect(upload.mock.calls.map(([file]) => file.name)).toEqual([
    "a.jpg",
    "b.jpg",
    "b.jpg",
  ]);
  expect(second[0].result).toEqual({ id: "photo-a" });
});
