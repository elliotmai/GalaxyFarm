import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { Checkbox, Select, TextInput } from "../src/primitives/field.js";

/**
 * One way to report a mistake the browser caught (audit C13).
 *
 * A form that leaves it to the browser gets a bubble worded by the browser,
 * gone in a few seconds. Every field here answers under itself instead, the
 * first one takes the focus, and nothing is sent.
 */

function Form({ onSend }: { readonly onSend: () => void }) {
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onSend();
      }}
    >
      <TextInput label="Name" name="name" required />
      <TextInput label="Email" name="email" type="email" required />
      <Select
        label="Kind"
        name="kind"
        required
        defaultValue=""
        placeholder="Pick one"
        options={[{ value: "cow", label: "Cow" }]}
      />
      <Checkbox label="I agree" name="agree" required />
      <button type="submit">Send</button>
    </form>
  );
}

describe("a field the browser refuses", () => {
  it("answers under each field, focuses the first, and sends nothing", async () => {
    const user = userEvent.setup();
    const onSend = vi.fn();
    render(<Form onSend={onSend} />);

    await user.click(screen.getByRole("button", { name: "Send" }));

    expect(onSend).not.toHaveBeenCalled();
    const name = screen.getByRole("textbox", { name: /Name/ });
    expect(name).toHaveFocus();
    expect(name).toHaveAttribute("aria-invalid", "true");
    expect(name).toHaveAccessibleDescription("Fill this in.");
    expect(screen.getByRole("combobox", { name: /Kind/ })).toHaveAccessibleDescription(
      "Choose one.",
    );
    expect(screen.getByRole("checkbox", { name: "I agree" })).toHaveAccessibleDescription(
      "Tick this to go on.",
    );
  });

  it("says how to fix a bad email, and takes the sentence away once it would pass", async () => {
    const user = userEvent.setup();
    const onSend = vi.fn();
    render(<Form onSend={onSend} />);

    await user.type(screen.getByRole("textbox", { name: /Name/ }), "Pat");
    const email = screen.getByRole("textbox", { name: /Email/ });
    await user.type(email, "pat");
    await user.click(screen.getByRole("button", { name: "Send" }));
    expect(email).toHaveFocus();
    expect(email).toHaveAccessibleDescription("Enter an email address, like name@example.com.");

    await user.type(email, "@example.com");
    expect(email).toHaveAttribute("aria-invalid", "false");
    expect(email).not.toHaveAccessibleDescription();

    await user.selectOptions(screen.getByRole("combobox", { name: /Kind/ }), "cow");
    await user.click(screen.getByRole("checkbox", { name: "I agree" }));
    await user.click(screen.getByRole("button", { name: "Send" }));
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it("takes the sentence away when the form fills the box itself", async () => {
    const user = userEvent.setup();
    // A pick from a list: the value arrives by a draw, with no change event on the box.
    function Picker() {
      const [bull, setBull] = useState("");
      return (
        <form>
          <TextInput label="Bull" name="bull" required value={bull} onChange={() => undefined} />
          <button type="button" onClick={() => setBull("Comet")}>
            Pick Comet
          </button>
          <button type="submit">Save</button>
        </form>
      );
    }
    render(<Picker />);
    const bull = screen.getByRole("textbox", { name: /Bull/ });

    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(bull).toHaveAccessibleDescription("Fill this in.");

    await user.click(screen.getByRole("button", { name: "Pick Comet" }));
    expect(bull).not.toHaveAccessibleDescription();
    expect(bull).toHaveAttribute("aria-invalid", "false");
  });

  it("opens a folded section that hides the field it refused", async () => {
    const user = userEvent.setup();
    render(
      <form>
        <details>
          <summary>More about her</summary>
          <TextInput label="Breed" name="breed" required />
        </details>
        <button type="submit">Save</button>
      </form>,
    );
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText("More about her").closest("details")).toHaveAttribute("open");
    expect(screen.getByLabelText(/Breed/)).toHaveFocus();
  });

  it("takes a decimal in a box that asks for the decimal keypad, and a whole number in one that does not", async () => {
    const user = userEvent.setup();
    const onSend = vi.fn();
    render(
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSend();
        }}
      >
        <TextInput label="Dose" name="dose" type="number" inputMode="decimal" />
        <TextInput label="Straws" name="straws" type="number" inputMode="numeric" />
        <button type="submit">Save</button>
      </form>,
    );
    await user.type(screen.getByRole("spinbutton", { name: "Dose" }), "2.5");
    await user.type(screen.getByRole("spinbutton", { name: "Straws" }), "2.5");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(onSend).not.toHaveBeenCalled();
    expect(screen.getByRole("spinbutton", { name: "Dose" })).not.toHaveAccessibleDescription();
    const straws = screen.getByRole("spinbutton", { name: "Straws" });
    expect(straws).toHaveAccessibleDescription("Enter a whole number.");
    expect(straws).toHaveFocus();

    await user.clear(straws);
    await user.type(straws, "3");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it("lets the form's own word on a field come first", async () => {
    const user = userEvent.setup();
    render(
      <form>
        <TextInput label="Weight" name="weight" required error="Enter the weight" />
        <button type="submit">Save</button>
      </form>,
    );
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("textbox", { name: /Weight/ })).toHaveAccessibleDescription(
      "Enter the weight",
    );
  });
});
