"use client";

import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui";

type ScreenErrorCardProps = {
  testId: string;
  errorTestId: string;
  title: string;
  message: string;
  retryLabel: string;
  onRetry: () => void;
};

export const ScreenErrorCard = ({
  testId,
  errorTestId,
  title,
  message,
  retryLabel,
  onRetry,
}: Readonly<ScreenErrorCardProps>) => (
  <Card data-testid={testId}>
    <CardHeader>
      <CardTitle>{title}</CardTitle>
    </CardHeader>
    <CardContent className="flex flex-col items-start gap-3">
      <p data-testid={errorTestId} className="text-sm text-destructive">
        {message}
      </p>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => void onRetry()}
      >
        {retryLabel}
      </Button>
    </CardContent>
  </Card>
);
