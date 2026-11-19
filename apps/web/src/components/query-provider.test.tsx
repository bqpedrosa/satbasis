import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { QueryProvider } from "./query-provider";

type ClientProbeProps = {
  label: string;
  onClient: (client: QueryClient) => void;
};

const ClientProbe = ({ label, onClient }: Readonly<ClientProbeProps>) => {
  const client = useQueryClient();

  onClient(client);

  return (
    <p>{`${label} ${String(client.getQueryData(["probe"]) ?? "empty")}`}</p>
  );
};

describe("QueryProvider", () => {
  it("renders its children with the query client from context", () => {
    const clients: QueryClient[] = [];

    render(
      <QueryProvider>
        <ClientProbe
          label="first"
          onClient={(client) => clients.push(client)}
        />
        <ClientProbe
          label="second"
          onClient={(client) => clients.push(client)}
        />
      </QueryProvider>,
    );

    expect(screen.getByText("first empty")).toBeInTheDocument();
    expect(screen.getByText("second empty")).toBeInTheDocument();
    expect(clients).toHaveLength(2);
    expect(clients[1]).toBe(clients[0]);
  });

  it("keeps one client, and its cache, across a re-render", () => {
    const clients: QueryClient[] = [];
    const onClient = (client: QueryClient) => clients.push(client);

    const { rerender } = render(
      <QueryProvider>
        <ClientProbe label="probe" onClient={onClient} />
      </QueryProvider>,
    );

    clients[0]?.setQueryData(["probe"], "kept");

    rerender(
      <QueryProvider>
        <ClientProbe label="probe" onClient={onClient} />
      </QueryProvider>,
    );

    expect(clients).toHaveLength(2);
    expect(clients[1]).toBe(clients[0]);
    expect(screen.getByText("probe kept")).toBeInTheDocument();
  });
});
