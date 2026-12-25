/** Stands in for a missing photo: dogs and cats take turns. */
export function PetFace({ id }: { id: number }) {
  return (
    <svg aria-hidden="true" className={`face tone-${id % 4}`} viewBox="0 0 200 200">
      {id % 2 ? <Dog /> : <Cat />}
    </svg>
  );
}

function Dog() {
  return (
    <>
      <path className="fur" d="M38 200c0-34 26-52 62-52s62 18 62 52z" />
      <path className="fur" d="M100 38c36 0 54 24 54 60s-22 66-54 66-54-30-54-66 18-60 54-60z" />
      <path className="patch" d="M108 39c30 2 46 26 46 57-10 14-34 16-44 0-8-14-8-40-2-57z" />
      <path className="ear" d="M66 44C40 36 20 56 20 90c0 26 12 40 22 38 14-4 12-50 24-84z" />
      <path className="ear" d="M134 44c26-8 46 12 46 46 0 26-12 40-22 38-14-4-12-50-24-84z" />
      <ellipse className="muzzle" cx="100" cy="130" rx="33" ry="27" />
      <circle className="dark" cx="79" cy="94" r="8" />
      <circle className="dark" cx="121" cy="94" r="8" />
      <path className="dark" d="M86 114c0-7 28-7 28 0 0 8-9 14-14 14s-14-6-14-14z" />
      <path className="line" d="M100 128v8m-15 1c4 9 15 7 15-1 0 8 11 10 15 1" />
    </>
  );
}

function Cat() {
  return (
    <>
      <path className="fur" d="M46 200c0-32 22-48 54-48s54 16 54 48z" />
      <path
        className="ear"
        d="M44 92c-6-30-4-54 4-62 14 2 30 14 40 28zM156 92c6-30 4-54-4-62-14 2-30 14-40 28z"
      />
      <path className="fur" d="M100 48c40 0 62 24 62 58s-26 58-62 58-62-24-62-58 22-58 62-58z" />
      <path
        className="patch"
        d="M88 49h24l-5 26h-14zM64 56l12-5 6 20-8 3zM136 56l-12-5-6 20 8 3z"
      />
      <ellipse className="muzzle" cx="100" cy="132" rx="28" ry="20" />
      <ellipse className="dark" cx="74" cy="104" rx="7" ry="10" />
      <ellipse className="dark" cx="126" cy="104" rx="7" ry="10" />
      <path className="dark" d="M91 121h18l-9 9z" />
      <path
        className="line"
        d="M100 130v5m-13 1c3 7 13 6 13-1 0 7 10 8 13 1M62 124l-34-6m34 16-32 5M138 124l34-6m-34 16 32 5"
      />
    </>
  );
}
