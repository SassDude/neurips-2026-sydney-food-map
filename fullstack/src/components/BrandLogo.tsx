import Image from "next/image";

interface BrandLogoProps {
  size?: "sm" | "md";
}

export function BrandLogo({ size = "md" }: BrandLogoProps) {
  return (
    <Image
      src="/logo.svg"
      alt="wheresgood"
      width={154}
      height={31}
      unoptimized
      className={`block h-auto shrink-0 rounded-[10px] bg-peach px-2 py-[3px] select-none ${
        size === "sm" ? "w-32" : "w-32 sm:w-[170px]"
      }`}
    />
  );
}
