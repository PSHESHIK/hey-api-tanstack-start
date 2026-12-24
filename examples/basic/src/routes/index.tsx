import { createFileRoute, useRouter } from '@tanstack/react-router';

import { createPetFn, listPetsFn } from '../client/tanstack-start.gen';

export const Route = createFileRoute('/')({
  component: Home,
  loader: () => listPetsFn({ data: { query: { limit: 50 } } }),
});

function Home() {
  const pets = Route.useLoaderData();
  const router = useRouter();
  return (
    <main>
      <h1>Pets</h1>
      <ul>
        {pets.map((pet) => (
          <li key={pet.id}>{pet.name}</li>
        ))}
      </ul>
      <button
        onClick={async () => {
          await createPetFn({ data: { body: { name: 'Bella' } } });
          await router.invalidate();
        }}
      >
        Add Bella
      </button>
    </main>
  );
}
