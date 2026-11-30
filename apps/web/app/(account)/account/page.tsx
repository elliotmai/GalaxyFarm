import { MyAnimals } from "@/app/(account)/account/_components/my-animals";

export const metadata = { title: "My Animals" };
export const dynamic = "force-dynamic";

export default function AccountPage() {
  return <MyAnimals />;
}
