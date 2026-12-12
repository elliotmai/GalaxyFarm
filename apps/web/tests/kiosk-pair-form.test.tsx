import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * What the pairing screen can tell somebody about why it is asking (spec §4.4).
 *
 * The form renders only when the server found no device token. Reaching it is
 * therefore already "this screen has no credential" — but *why* is the whole
 * question, and the browser holds the one clue the server cannot see. The
 * `deviceId` written into `localStorage` at pairing survives anything short of
 * a full storage wipe, so finding it beside a missing cookie means cookies
 * specifically were cleared, which is not something this app ever does.
 *
 * That is a hint, not a verdict, and these assertions hold it to being one: it
 * appears when there is a reason to show it, stays away when there is not, and
 * a browser that refuses to answer at all is not treated as having answered.
 */

vi.mock("next-auth/react", () => ({ signIn: vi.fn() }));
vi.mock("@/app/(kiosk)/kiosk/pair/_actions", () => ({ redeemPairingCode: vi.fn() }));

const { DEVICE_ID_STORAGE_KEY } = await import("../lib/local/device-id.js");
const { PairForm } = await import("../app/(kiosk)/kiosk/pair/pair-form.js");

const CLEARED_COOKIES = /cleared this browser.s cookies/i;

beforeEach(() => {
  globalThis.localStorage?.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the pairing screen's account of why it is asking", () => {
  it("says nothing extra to a screen that has never been paired", async () => {
    render(<PairForm />);

    // Nothing was cleared — this is a new tablet, and inventing a cause for it
    // would be worse than silence.
    expect(await screen.findByRole("button", { name: /pair this screen/i })).toBeInTheDocument();
    expect(screen.queryByText(CLEARED_COOKIES)).not.toBeInTheDocument();
  });

  it("names cookie clearing when everything but the credential survived", async () => {
    // Written beside the token at pairing, and never removed by the app.
    globalThis.localStorage.setItem(DEVICE_ID_STORAGE_KEY, "01ARZ3NDEKTSV4RRFFQ69G5FP1");

    render(<PairForm />);

    // The one thing the server cannot see, said where somebody is standing.
    expect(await screen.findByText(CLEARED_COOKIES)).toBeInTheDocument();
  });

  it("claims nothing when the browser refuses to answer", async () => {
    // A browser set to block site data throws on access rather than returning
    // null. Not knowing is not the same as knowing there was nothing.
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("The operation is insecure.");
    });

    render(<PairForm />);

    expect(await screen.findByRole("button", { name: /pair this screen/i })).toBeInTheDocument();
    expect(screen.queryByText(CLEARED_COOKIES)).not.toBeInTheDocument();
  });
});

describe("the code as it reaches the form", () => {
  it("keeps a pasted code whole when a space came with it", async () => {
    render(<PairForm />);

    const field = await screen.findByLabelText(/pairing code/i);
    fireEvent.change(field, { target: { value: " ab12cd " } });

    expect(field).toHaveValue("AB12CD");
  });

  it("fills in the code the owner's QR code carried, and takes it out of the address", async () => {
    window.history.replaceState(null, "", "/kiosk/pair#code=ab12cd");

    render(<PairForm />);

    expect(await screen.findByDisplayValue("AB12CD")).toBeInTheDocument();
    expect(window.location.hash).toBe("");

    // A second scan, with the page already open.
    window.location.hash = "code=zz99zz";
    window.dispatchEvent(new HashChangeEvent("hashchange"));
    expect(await screen.findByDisplayValue("ZZ99ZZ")).toBeInTheDocument();
  });
});

describe("sending the code (audit A28)", () => {
  it("asks once for two taps, and gives the form back when the farm does not answer", async () => {
    const { redeemPairingCode } = await import("@/app/(kiosk)/kiosk/pair/_actions");
    let fail = (_reason: Error) => {};
    vi.mocked(redeemPairingCode).mockImplementation(
      () => new Promise((_resolve, reject) => (fail = reject)),
    );
    render(<PairForm />);
    fireEvent.change(await screen.findByLabelText(/pairing code/i), {
      target: { value: "AB12CD" },
    });
    const form = screen.getByRole("button", { name: /pair this screen/i }).closest("form")!;

    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(redeemPairingCode).toHaveBeenCalledOnce();

    fail(new Error("Failed to fetch"));
    expect(
      await screen.findByText("No answer from the farm. Check the Wi-Fi and try again."),
    ).toBeInTheDocument();
    fireEvent.submit(form);
    expect(redeemPairingCode).toHaveBeenCalledTimes(2);
  });

  it("says so, and gives the form back, when the session never starts", async () => {
    // The code is spent and the Wi-Fi drops before the sign-in answers.
    const { redeemPairingCode } = await import("@/app/(kiosk)/kiosk/pair/_actions");
    const { signIn } = await import("next-auth/react");
    vi.mocked(redeemPairingCode).mockResolvedValue({
      ok: true,
      token: "made-up",
      deviceId: "01ARZ3NDEKTSV4RRFFQ69G5FD1",
    } as never);
    vi.mocked(signIn).mockRejectedValue(new Error("Failed to fetch"));
    render(<PairForm />);
    fireEvent.change(await screen.findByLabelText(/pairing code/i), {
      target: { value: "AB12CD" },
    });

    fireEvent.submit(screen.getByRole("button", { name: /pair this screen/i }).closest("form")!);

    expect(await screen.findByText(/could not start its session/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /pair this screen/i })).toBeEnabled();
    // Not paired, so nothing is kept that says it was.
    expect(globalThis.localStorage.getItem(DEVICE_ID_STORAGE_KEY)).toBeNull();
  });
});
