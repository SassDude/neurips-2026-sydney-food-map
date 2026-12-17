import { handleDinner } from "@/lib/dinner-service";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  return handleDinner(request, (await context.params).id);
}

export { GET as POST, GET as PATCH };
