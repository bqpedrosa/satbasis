import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Button } from "@/components/ui";

describe("Button", () => {
  it("renders its children", () => {
    render(<Button>Save</Button>);

    expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();
  });

  it("marks itself as a button slot", () => {
    render(<Button>Save</Button>);

    expect(screen.getByRole("button")).toHaveAttribute("data-slot", "button");
  });

  it("forwards click handlers", () => {
    const onClick = vi.fn();

    render(<Button onClick={onClick}>Save</Button>);
    fireEvent.click(screen.getByRole("button"));

    expect(onClick).toHaveBeenCalledOnce();
  });

  it("merges caller class names", () => {
    render(<Button className="custom-class">Save</Button>);

    expect(screen.getByRole("button")).toHaveClass("custom-class");
  });
});
