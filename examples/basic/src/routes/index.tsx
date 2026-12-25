import { createFileRoute, useRouter } from '@tanstack/react-router';
import { toFormData } from 'hey-api-tanstack-start/runtime';

import { createPetFn, listPetsFn, uploadPhotoFn } from '../client/tanstack-start.gen';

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
          <li key={pet.id}>
            {pet.name} {pet.photo && `(${pet.photo})`}{' '}
            <input
              aria-label={`Photo of ${pet.name}`}
              type="file"
              onChange={async (event) => {
                const photo = event.target.files?.[0];
                if (!photo) return;
                await uploadPhotoFn({
                  data: toFormData({ body: { photo }, path: { petId: pet.id } }),
                });
                await router.invalidate();
              }}
            />
          </li>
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
