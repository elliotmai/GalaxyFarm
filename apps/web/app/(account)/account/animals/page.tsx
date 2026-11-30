import { MyAnimals } from "@/app/(account)/account/_components/my-animals";

export const metadata = { title: "Animals" };
export const dynamic = "force-dynamic";

export default function AccountAnimalsPage() {
  return <MyAnimals />;
}
