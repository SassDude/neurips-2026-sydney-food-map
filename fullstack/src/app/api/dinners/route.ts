import { handleDinner } from "@/lib/dinner-service";

export function POST(request: Request) {
  return handleDinner(request);
}
