import React from 'react';
import { motion } from 'motion/react';
import { cn } from '../lib/utils';

export function CollectibleCard({
  children,
  className = '',
  interactive = false,
  onClick,
}) {
  const Component = interactive ? motion.div : 'div';
  const motionProps = interactive
    ? {
        whileHover: { y: -4, x: -2 },
        whileTap: { y: 2, x: 2 },
        transition: { duration: 0.14 },
      }
    : {};

  return (
    <Component
      onClick={onClick}
      className={cn(
        'overflow-hidden rounded-[20px] border-[3px] border-[#111111] bg-white shadow-[6px_6px_0px_#111111]',
        interactive && 'cursor-pointer transition-shadow hover:shadow-[8px_8px_0px_#111111]',
        className
      )}
      {...motionProps}
    >
      {children}
    </Component>
  );
}
