import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';

import {
  createPetMutation,
  listPetsOptions,
  uploadPhotoMutation,
} from '../client/tanstack-start.gen';

const petsOptions = listPetsOptions({ query: { limit: 50 } });

export const Route = createFileRoute('/')({
  component: Home,
  loader: ({ context }) => context.queryClient.ensureQueryData(petsOptions),
});

function Home() {
  const { data: pets } = useSuspenseQuery(petsOptions);
  const queryClient = useQueryClient();
  const onSuccess = () => queryClient.invalidateQueries(listPetsOptions());
  const createPet = useMutation({ ...createPetMutation(), onSuccess });
  const uploadPhoto = useMutation({ ...uploadPhotoMutation(), onSuccess });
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
              onChange={(event) => {
                const photo = event.target.files?.[0];
                if (photo) uploadPhoto.mutate({ body: { photo }, path: { petId: pet.id } });
              }}
            />
          </li>
        ))}
      </ul>
      <button onClick={() => createPet.mutate({ body: { name: 'Bella' } })}>Add Bella</button>
    </main>
  );
}
