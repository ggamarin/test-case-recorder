export const uid = () => crypto.randomUUID().slice(0, 8);

export const newCase = () => ({
  id: uid(), title: '', preconditions: '', priority: '', steps: [], createdAt: Date.now(), updatedAt: Date.now(),
});

export const newStep = (data) => ({ id: uid(), text: null, expected: [], tab: 1, at: Date.now(), ...data });

export const newCheck = (data) => ({ id: uid(), text: null, tab: 1, ...data });
