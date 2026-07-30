import type { Metadata } from "next";
import RentalAdminPrototype from "./rental-admin";

export const metadata: Metadata = {
  title: "Haobot 号码租赁后台",
  description: "号码池、套餐与租赁业务管理原型",
};

export default function Home() {
  return <RentalAdminPrototype />;
}
