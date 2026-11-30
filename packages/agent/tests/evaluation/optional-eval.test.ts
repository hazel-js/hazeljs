describe('optional Eval peer', () => {
  afterEach(() => {
    jest.dontMock('@hazeljs/eval');
  });

  it('loads the Agent entry point when Eval is missing', () => {
    const missingPeer = Object.assign(new Error("Cannot find module '@hazeljs/eval'"), {
      code: 'MODULE_NOT_FOUND',
    });
    const loadEval = jest.fn(() => {
      throw missingPeer;
    });
    jest.doMock('@hazeljs/eval', loadEval);

    jest.isolateModules(() => {
      const agent = jest.requireActual<typeof import('../../src')>('../../src');

      expect(typeof agent.AgentRuntime).toBe('function');
      expect(loadEval).not.toHaveBeenCalled();

      expect(() => agent.trajectoryScore(['lookup'], [])).toThrow(missingPeer);
      expect(() => agent.toolCallAccuracy(['lookup'], [])).toThrow(missingPeer);
      expect(() =>
        agent.evaluateAgentTrajectory(
          { id: 'order-status', input: 'Where is my order?', expectedToolCalls: ['lookup'] },
          []
        )
      ).toThrow(missingPeer);
    });
  });

  it('delegates each evaluation export to Eval when installed', () => {
    const trajectoryScore = jest.fn(() => 0.5);
    const toolCallAccuracy = jest.fn(() => 1);
    jest.doMock('@hazeljs/eval', () => ({ trajectoryScore, toolCallAccuracy }));

    jest.isolateModules(() => {
      const agent = jest.requireActual<typeof import('../../src')>('../../src');
      const expected = ['lookup', 'reply'];
      const actual = ['reply', 'lookup'];

      expect(agent.trajectoryScore(expected, actual)).toBe(0.5);
      expect(agent.toolCallAccuracy(expected, actual)).toBe(1);
      expect(
        agent.evaluateAgentTrajectory(
          { id: 'order-status', input: 'Where is my order?', expectedToolCalls: expected },
          actual
        )
      ).toEqual({ caseId: 'order-status', trajectoryScore: 0.5, toolAccuracy: 1 });

      expect(trajectoryScore.mock.calls).toEqual([
        [expected, actual],
        [expected, actual],
      ]);
      expect(toolCallAccuracy.mock.calls).toEqual([
        [expected, actual],
        [expected, actual],
      ]);
    });
  });
});
