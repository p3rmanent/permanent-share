"use client";

import * as Primitive from "@radix-ui/react-tooltip";
import type { ReactNode } from "react";

export function Tooltip({
	label,
	children,
}: {
	label: ReactNode;
	children: ReactNode;
}) {
	return (
		<Primitive.Provider delayDuration={200}>
			<Primitive.Root>
				<Primitive.Trigger asChild>{children}</Primitive.Trigger>
				<Primitive.Portal>
					<Primitive.Content
						sideOffset={4}
						collisionPadding={8}
						className="z-50 max-w-60 rounded-md bg-tooltip px-1.5 py-0.5 text-base font-medium text-tooltip-foreground data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=delayed-open]:animate-in data-[state=delayed-open]:fade-in-0 data-[state=delayed-open]:zoom-in-95"
					>
						{label}
						<Primitive.Arrow className="fill-tooltip" width={12} height={6} />
					</Primitive.Content>
				</Primitive.Portal>
			</Primitive.Root>
		</Primitive.Provider>
	);
}
