import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { readEvents } from 'hey-api-tanstack-start/runtime';
import { type DragEvent, useEffect, useState } from 'react';

import {
  createPetMutation,
  getPhotoFn,
  listPetsOptions,
  uploadPhotoMutation,
  watchPetsFn,
} from '../client/tanstack-start.gen';
import type { Pet } from '../client/types.gen';
import { PetFace } from '../components/PetFace';
import { useObjectUrl } from '../components/useObjectUrl';

export const Route = createFileRoute('/')({
  component: Home,
  loader: ({ context }) => context.queryClient.ensureQueryData(listPetsOptions()),
});

function Home() {
  const { data: pets } = useSuspenseQuery(listPetsOptions());
  return (
    <>
      <header>
        <div className="wrap">
          <div>
            <h1>Pets</h1>
            <p>{pets.length === 1 ? '1 pet lives here' : `${pets.length} pets live here`}</p>
          </div>
          <AddPet />
        </div>
      </header>
      <main className="wrap">
        <ul className="pets" aria-label="Pets">
          {pets.map((pet) => (
            <PetCard key={pet.id} pet={pet} />
          ))}
        </ul>
        <LatestChanges />
      </main>
      <footer className="wrap">
        Everything here goes through generated server functions, so the API token never reaches your
        browser.
      </footer>
    </>
  );
}

function AddPet() {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const createPet = useMutation({
    ...createPetMutation(),
    onSuccess: () => {
      setName('');
      return queryClient.invalidateQueries(listPetsOptions());
    },
  });
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (name.trim() && !createPet.isPending) createPet.mutate({ body: { name: name.trim() } });
      }}
    >
      <label htmlFor="name">Who is new?</label>
      <div className="field">
        <input
          autoComplete="off"
          id="name"
          maxLength={40}
          onChange={(event) => setName(event.target.value)}
          placeholder="Bella"
          required
          value={name}
        />
        <button type="submit">{createPet.isPending ? 'Adding…' : 'Add pet'}</button>
      </div>
      {createPet.error && <p role="alert">Could not add the pet: {createPet.error.message}</p>}
    </form>
  );
}

function PetCard({ pet }: { pet: Pet }) {
  const queryClient = useQueryClient();
  const [dragging, setDragging] = useState(false);
  const [problem, setProblem] = useState('');
  const uploadPhoto = useMutation({
    ...uploadPhotoMutation(),
    onError: (error) => setProblem(`Could not save the photo: ${error.message}`),
    onSuccess: () => queryClient.invalidateQueries(listPetsOptions()),
  });
  const photo = useQuery({
    enabled: Boolean(pet.photo),
    queryFn: async () => (await getPhotoFn({ data: { path: { petId: pet.id } } })).blob(),
    queryKey: ['getPhoto', pet.id, pet.photo],
  });
  const photoUrl = useObjectUrl(photo.data);

  const upload = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setProblem('That file is not a picture. Try a JPG or PNG.');
      return;
    }
    setProblem('');
    uploadPhoto.mutate({ body: { photo: file }, path: { petId: pet.id } });
  };
  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    upload(event.dataTransfer.files[0]);
  };

  return (
    <li>
      <label
        className={dragging ? 'photo dragging' : 'photo'}
        onDragLeave={() => setDragging(false)}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDrop={onDrop}
      >
        {photoUrl ? <img alt={pet.name} src={photoUrl} /> : <PetFace id={pet.id} />}
        <input
          accept="image/*"
          aria-label={`${pet.photo ? 'Change' : 'Add'} photo of ${pet.name}`}
          disabled={uploadPhoto.isPending}
          onChange={(event) => {
            upload(event.target.files?.[0]);
            event.target.value = '';
          }}
          type="file"
        />
        <span>
          {uploadPhoto.isPending ? 'Saving…' : pet.photo ? 'Change photo' : 'Add a photo'}
        </span>
      </label>
      <div className="about">
        <h2>{pet.name}</h2>
        {photoUrl && (
          <a aria-label={`Download photo of ${pet.name}`} download={pet.name} href={photoUrl}>
            Download
          </a>
        )}
      </div>
      {problem && <p role="alert">{problem}</p>}
    </li>
  );
}

function LatestChanges() {
  const queryClient = useQueryClient();
  const [changes, setChanges] = useState<Array<{ id: number; text: string; time: string }>>([]);
  const [problem, setProblem] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    const watch = async () => {
      const events = readEvents(watchPetsFn, { retries: Infinity, signal: controller.signal });
      for await (const pet of events) {
        const text = pet.photo ? `${pet.name} has a new photo` : `${pet.name} moved in`;
        const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        setChanges((previous) => [
          { id: (previous[0]?.id ?? 0) + 1, text, time },
          ...previous.slice(0, 5),
        ]);
        void queryClient.invalidateQueries(listPetsOptions());
      }
    };
    watch().catch((error: Error) => setProblem(error.message));
    return () => controller.abort();
  }, [queryClient]);
  return (
    <section aria-labelledby="changes">
      <h2 id="changes">Latest changes</h2>
      {changes.length === 0 && (
        <p>
          Nothing yet. Open this page in a second tab, add a pet there, and watch it show up here.
        </p>
      )}
      <ol aria-live="polite">
        {changes.map(({ id, text, time }) => (
          <li key={id}>
            {text} <time>{time}</time>
          </li>
        ))}
      </ol>
      {problem && <p role="alert">Live updates stopped: {problem}</p>}
    </section>
  );
}
