import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const push = vi.fn();
const sendRequest = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: () => {}, refresh: () => {} }),
}));

vi.mock("../app/(account)/account/requests/_actions", () => ({
  sendRequest: (...args: unknown[]) => sendRequest(...args),
}));

const { RequestForm } = await import("../app/(account)/account/requests/new/request-form.js");

beforeEach(() => {
  push.mockReset();
  sendRequest.mockReset();
});

describe("portal request form", () => {
  it("confirms a sent request on the page and points to the list", async () => {
    sendRequest.mockResolvedValue({ ok: true });
    render(<RequestForm initialKind="boarding" />);

    fireEvent.click(screen.getByRole("button", { name: "Review request" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, send it" }));

    expect(await screen.findByText("Request sent")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Yes, send it" })).toBeNull();
    expect(screen.getByRole("link", { name: "See your requests" })).toHaveAttribute(
      "href",
      "/account/requests?sent=1",
    );
    await waitFor(() => expect(push).toHaveBeenCalledWith("/account/requests?sent=1"));
    expect(sendRequest).toHaveBeenCalledWith(expect.objectContaining({ kind: "boarding" }));
  });

  it("does not send on the first tap: it shows what would be sent", () => {
    render(<RequestForm initialKind="breeding" />);

    fireEvent.click(screen.getByRole("button", { name: "Review request" }));

    expect(sendRequest).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent("Send it?");
  });

  it("keeps the form and says why when the send is refused", async () => {
    sendRequest.mockResolvedValue({ ok: false, error: "Say how many head." });
    render(<RequestForm initialKind="boarding" />);

    fireEvent.click(screen.getByRole("button", { name: "Review request" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, send it" }));

    expect(await screen.findByText("Say how many head.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Yes, send it" })).toBeInTheDocument();
    expect(screen.queryByText("Request sent")).toBeNull();
    expect(push).not.toHaveBeenCalled();
  });
});
