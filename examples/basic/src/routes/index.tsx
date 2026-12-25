import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { readEvents } from 'hey-api-tanstack-start/runtime';
import { useEffect, useState } from 'react';

import {
  createPetMutation,
  getPhotoFn,
  listPetsOptions,
  uploadPhotoMutation,
  watchPetsFn,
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
            {pet.name}{' '}
            {pet.photo && <button onClick={() => savePhoto(pet.id)}>Save {pet.photo}</button>}{' '}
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
      <LatestChange />
    </main>
  );
}

async function savePhoto(petId: number) {
  const response = await getPhotoFn({ data: { path: { petId } } });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(await response.blob());
  link.download = `pet-${petId}`;
  link.click();
  URL.revokeObjectURL(link.href);
}

function LatestChange() {
  const [message, setMessage] = useState('Nothing yet');
  useEffect(() => {
    const controller = new AbortController();
    const watch = async () => {
      for await (const pet of readEvents(watchPetsFn, {
        retries: Infinity,
        signal: controller.signal,
      })) {
        setMessage(`${pet.name} was added or changed`);
      }
    };
    watch().catch((error: Error) => setMessage(error.message));
    return () => controller.abort();
  }, []);
  return <p>Latest change: {message}</p>;
}
